#!/bin/bash
# Store Xem Cùng's Gemini API key without echoing it or putting it in shell history.
set -euo pipefail
umask 077
folder="$HOME/.xem-cung"
mkdir -p "$folder"
read -r -s -p "Dán khóa Gemini API rồi nhấn Enter (ký tự không hiện): " key </dev/tty
printf '\n'
if [[ -z "$key" || "$key" =~ [[:space:]] || "${#key}" -gt 512 ]]; then
  printf 'Khóa không hợp lệ; cấu hình chưa thay đổi.\n' >&2
  exit 1
fi
tmp=$(mktemp "$folder/.gemini-key.XXXXXX")
trap 'rm -f "$tmp"' EXIT
printf '%s\n' "$key" >"$tmp"
unset key
mv -f "$tmp" "$folder/gemini.key"
printf 'Đã lưu khóa Gemini vào cấu hình riêng trên Mac.\n'
