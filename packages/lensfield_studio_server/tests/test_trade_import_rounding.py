import unittest
from datetime import datetime
from decimal import Decimal

from app.routers.trade_records import TradeInput
from app.services.trade_export import build_trade_workbook
from app.services.trade_import import parse_trade_workbook


class ImportRoundingTests(unittest.TestCase):
    def test_rounds_prices_and_money_and_keeps_lots_integral(self):
        row = {'id': 1, 'account_id': 1, 'contract': 'jm2705', 'lots': 2,
               'direction': 'long', 'open_time': datetime(2026, 1, 2, 9),
               'open_price': Decimal('1250.125'), 'close_time': datetime(2026, 1, 2, 10),
               'close_price': Decimal('1251.234'), 'fee': Decimal('1.235'),
               'profit': Decimal('-2.345'), 'open_reason': '', 'close_reason': '',
               'reflection': '', 'tags': [], 'screenshots': []}
        parsed = parse_trade_workbook(build_trade_workbook([row]))[0][1]
        result = TradeInput.model_validate(parsed)
        self.assertEqual((result.open_price, result.close_price, result.fee, result.profit),
                         tuple(map(Decimal, ('1250.13', '1251.23', '1.24', '-2.35'))))
        with self.assertRaisesRegex(ValueError, '手续费不能为负数'):
            parse_trade_workbook(build_trade_workbook([{**row, 'fee': Decimal('-0.001')}]))


if __name__ == '__main__':
    unittest.main()
