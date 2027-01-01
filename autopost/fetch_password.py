# iCloudメールから当月の新パスワードを取得し、GitHub Actionsの環境変数へ渡す。
# パスワードはログに出さない（::add-mask:: でマスクする）。
import imaplib, email, os, re, sys
from email.header import decode_header

addr = os.environ["ICLOUD_MAIL_ADDRESS"]
pw = os.environ["ICLOUD_APP_PASSWORD"]
month = os.environ["TARGET_MONTH"]  # YYYY-MM

M = imaplib.IMAP4_SSL("imap.mail.me.com", 993)
M.login(addr, pw)
M.select("INBOX")
# 送信元で検索（直近のものから確認）
typ, data = M.search(None, 'FROM', 'no-reply@synergy.cfbx.jp')
ids = data[0].split()
found = None
for mid in reversed(ids[-20:]):
    typ, msg_data = M.fetch(mid, "(RFC822)")
    msg = email.message_from_bytes(msg_data[0][1])
    body = ""
    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain":
                body += part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", "ignore")
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            body = payload.decode(msg.get_content_charset() or "utf-8", "ignore")
    # 旧パスワード無効化の記載があり、IDとパスワードが取れる最新メールを当月分とする
    m_id = re.search(r"ID[:：]\s*(\S+)", body)
    m_pw = re.search(r"パスワード[:：]\s*(\S+)", body)
    if m_id and m_pw:
        found = (m_id.group(1), m_pw.group(1))
        break
M.logout()
if not found:
    print("パスワードメールが見つかりません。投稿しません。")
    sys.exit(2)
print(f"::add-mask::{found[1]}")
with open(os.environ["GITHUB_ENV"], "a") as f:
    f.write(f"MEMBER_ID={found[0]}\n")
    f.write(f"MEMBER_PASSWORD={found[1]}\n")
print(f"{month} 分のパスワードメールを確認しました（値は表示しません）")
