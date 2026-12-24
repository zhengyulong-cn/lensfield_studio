"""Independent WebSocket for chart drawing snapshots."""

import json
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, model_validator

from app.infrastructure import drawing_repository
from app.infrastructure.kline_repository import make_symbol

router = APIRouter(prefix="/drawings", tags=["drawings"])
logger = logging.getLogger(__name__)


class Message(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    type: Literal["load", "save"]
    requestId: Annotated[str, Field(min_length=1, max_length=100)]
    symbol: Annotated[str, Field(min_length=1, max_length=200)]
    drawings: list[dict] | None = None

    @model_validator(mode="after")
    def validate_payload(self):
        if self.type == "save":
            if self.drawings is None:
                raise ValueError("drawings is required")
            json.dumps(self.drawings, allow_nan=False)
            ids = set()
            for item in self.drawings:
                drawing_id = item.get("id")
                if (item.get("symbol") != self.symbol or not isinstance(drawing_id, str)
                        or not drawing_id or len(drawing_id) > 100 or drawing_id in ids):
                    raise ValueError("invalid drawing symbol or id")
                ids.add(drawing_id)
        elif self.drawings is not None:
            raise ValueError("drawings is only allowed for save")
        return self


symbol_adapter = TypeAdapter(tuple[str, str])


@router.websocket("/stream")
async def stream(socket: WebSocket):
    await socket.accept()
    try:
        while True:
            raw = await socket.receive_text()
            if len(raw.encode("utf-8")) > 5_000_000:
                await socket.close(code=1009)
                return
            request_id = None
            try:
                payload = json.loads(raw)
                if isinstance(payload, dict):
                    request_id = payload.get("requestId")
                message = Message.model_validate(payload)
                exchange, contract = symbol_adapter.validate_json(message.symbol)
                make_symbol(exchange, contract)
                async with socket.app.state.mysql_session_factory() as session:
                    if message.type == "load":
                        data = await drawing_repository.load(session, exchange, contract)
                    else:
                        await drawing_repository.save(session, exchange, contract, message.drawings)
                        data = None
                response = {"type": message.type, "requestId": message.requestId, "symbol": message.symbol}
                if message.type == "load":
                    response["drawings"] = data
                await socket.send_json(response)
            except (ValueError, TypeError, ValidationError, json.JSONDecodeError):
                await socket.send_json({"type": "error", "requestId": request_id, "message": "绘图数据格式无效"})
            except Exception:
                logger.exception("Failed to synchronize drawings")
                await socket.send_json({"type": "error", "requestId": request_id, "message": "绘图保存或读取失败"})
    except WebSocketDisconnect:
        pass
