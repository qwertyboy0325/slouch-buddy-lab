# Slouch Buddy｜Arduino Uno R3 實機版

適用 Arduino Uno R3（ATmega328P，5 V）。先解壓縮整包，保留每個資料夾內的 .ino、imu.h 和 sketch.yaml。使用 Arduino IDE 時，選「工具 → 開發板 → Arduino AVR Boards → Arduino Uno」，再選實際連接的序列埠。序列監控視窗設為 115200。程式使用內建 Wire，無須另裝 MPU6050 函式庫。

## 上傳哪一支

1. 只測感測器時，先拔掉馬達，開啟 hardware/imu_check/imu_check.ino。上傳後看序列監控，依提示擺好姿勢，按一下 D2 的外接按鍵並保持 12 秒。四種姿勢共三輪。
2. 正式展示用 hardware/slouch_buddy_imu/slouch_buddy_imu.ino。斷電接上馬達模組，再插 USB 上傳。兩支程式分開使用，後上傳的會取代前一支。可以直接上傳正式版。
3. 穿好後按一下外接校正鍵，坐直到短震一次，再駝背到短震兩次，每個姿勢約 4 秒。正式版開機也會自動校正。若板載 L 燈持續閃爍，查看序列訊息，修正接線或姿勢後再按校正鍵。

## 依 Uno 板上的腳名接線

| Uno R3 | 連接位置 |
|---|---|
| A4 | BSS138 的 HV1，LV1 接兩片 GY-521 的 SDA |
| A5 | BSS138 的 HV2，LV2 接兩片 GY-521 的 SCL |
| D2 | 常開按鈕，另一腳接 GND |
| D3 ~ | 1027 三線式 PWM 震動模組的 SIG，模組另接 5V 和 GND |
| D13 | 板載 L 燈，免外接 |
| 3.3V | BSS138 的 LV 與骨盆感測器 AD0（0x69） |
| 5V | BSS138 的 HV、1027 電源、已確認接受 5V 的 GY-521 模組 VCC |
| GND | 全部共地，含上背感測器 AD0（0x68） |

換線前拔掉 USB。附圖假設 GY-521 有板載 3.3V 穩壓且 I²C 上拉至 3.3V。AD0 不接 5V。D3 只接模組訊號，不能直接驅動裸馬達。

之前的 Nano 麵包板孔號、控制艙紙樣與 STL 不適用於 Uno，請將 Uno 獨立放在麵包板旁，用杜邦線接到電路。上衣前另量 Uno 連同插頭及線材的尺寸。

## Arduino CLI

兩個 sketch 都已預設 arduino:avr:uno。在解壓後的根目錄執行以下指令即可編譯。開發時使用 Arduino AVR Boards 1.8.8。

```sh
arduino-cli compile hardware/imu_check
arduino-cli compile hardware/slouch_buddy_imu
```

若取得的是含 wokwi 目錄的模擬包，該目錄的 sketch.ino 預載示範姿勢，僅用於模擬。
