# Nguồn dữ liệu từ điển

Các file trong thư mục này là dữ liệu của phần **Từ điển** trong app, chia theo chữ cái đầu của từ (`a.json` … `z.json`, `0.json` cho từ bắt đầu bằng số hay ký hiệu).

- `en/`: **Anh → Việt**, lấy từ các mục tiếng Anh của [Wiktionary tiếng Việt](https://vi.wiktionary.org/).
- `vi/`: **Việt → Anh**, lấy từ các mục tiếng Việt của [Wiktionary tiếng Anh](https://en.wiktionary.org/), cùng phần dịch sang tiếng Anh trong Wiktionary tiếng Việt.

Dữ liệu được trích xuất bởi [kaikki.org](https://kaikki.org/) (công cụ wiktextract, bản tải tháng 12/2026). Mỗi mục được rút gọn thành: từ, phiên âm IPA, các nghĩa theo từ loại (tối đa 8 nghĩa mỗi từ loại).

Nội dung Wiktionary được phát hành theo giấy phép [Creative Commons Attribution-ShareAlike (CC BY-SA)](https://creativecommons.org/licenses/by-sa/4.0/). Các file trong thư mục này giữ nguyên giấy phép đó: được dùng, sửa và chia sẻ lại, với điều kiện ghi nguồn Wiktionary và chia sẻ theo cùng giấy phép.

Mỗi phần tử là `[từ, IPA, [[từ loại, [nghĩa, …]], …]]`. Trong mỗi file, các từ được sắp theo dạng viết thường bỏ dấu.
