"""Set or rotate the sole login credential without putting a password on the command line."""

from getpass import getpass

from dotenv import set_key

from app.config import PROJECT_DIR, Settings
from app.services.auth import hash_password


def main():
    name = input("工作台用户名：").strip()
    if not 1 <= len(name) <= 64 or not name.isprintable() or "${" in name:
        raise SystemExit("请输入 1 至 64 个有效字符的用户名")
    password = getpass("登录密码（8 至 128 个字符，输入时不显示）：")
    if not 8 <= len(password) <= 128 or not password.strip():
        raise SystemExit("请使用 8 至 128 个字符的非空密码，未修改配置")
    if password != getpass("再次输入登录密码："):
        raise SystemExit("两次密码不一致，未修改配置")
    path = PROJECT_DIR / ".env"
    encoded = hash_password(password)
    set_key(path, "AUTH_PASSWORD_HASH", encoded)
    set_key(path, "AUTH_USERNAME", name)
    set_key(path, "AUTH_ENABLED", "true")
    settings = Settings(_env_file=path)
    if (
        not settings.auth_enabled
        or settings.auth_username != name
        or settings.auth_password_hash.get_secret_value() != encoded
    ):
        raise SystemExit(f"后端未读取到新登录配置，请检查 {path} 及同名环境变量。")
    print(f"登录配置已写入并验证 {path}。重启后端后生效，原登录会话将失效。")


if __name__ == "__main__":
    main()
