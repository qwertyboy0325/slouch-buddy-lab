# Slouch Buddy｜Arduino 電路實驗室

[直接在 Wokwi 執行](https://wokwi.com/projects/483447921576991745) · [完整開機校正與模擬故障](https://qwertyboy0325.github.io/slouch-buddy-lab/arduino/) · [採購清單](https://github.com/qwertyboy0325/slouch-buddy-lab/blob/main/arduino/BOM.md)

## Arduino Uno R3 實機版

校正時每次短震 0.5 秒。駝背程度達 40% 並持續 5 秒後，D3 的 PWM 從 0 起步，0.3 秒升到 160，1 秒升到 245，2.4 秒降回 0。回到 20% 以下時，姿勢狀態立刻復位，當次震動會跑完，所以可能同時看到 `state=0` 和 `pwm>0`。若仍維持提醒狀態，震完 30 秒後再提醒。按 D2 重校或系統判定感測器故障時會停止當次提醒。

[真人校正實驗室](https://qwertyboy0325.github.io/slouch-buddy-lab/calibration/) 支援手機影片、USB 序列記錄、動作標註和提醒門檻比較。請重新上傳含 ms 和 sync 的正式程式，錄影時拍到校正成功後的三次短閃。

**[下載 Uno R3 程式與接線圖（ZIP）](https://qwertyboy0325.github.io/slouch-buddy-lab/arduino/SlouchBuddy-Uno-R3.zip)** · [接線圖 PDF](Uno-R3-wiring.pdf) · [燒錄與校正說明](UNO-R3.md)

解壓縮後，在 Arduino IDE 選擇 Arduino Uno，序列監控設為 115200。請保留各程式資料夾裡的 `imu.h` 和 `sketch.yaml`。

- [正式程式](hardware/slouch_buddy_imu/slouch_buddy_imu.ino) 用於實機展示，開機時會進行坐直與駝背校正。
- [感測器測試](hardware/imu_check/imu_check.ino) 用於先測試兩片 MPU6050，測完再上傳正式程式。

## Wokwi 課堂示範

公開的 Wokwi 連結保留早期示範。新版柔和震動可在上方電路實驗室測試，或使用下載包內更新的 wokwi/sketch.ino。

1. 按綠色播放鍵，若序列監控擋住感測器，在電路區縮小檢視。左邊上背 MPU6050 預設 36.87°，右邊腰部 0°。示範版預載坐直和駝背參考角度，兩個角度的即時讀數來自 Wokwi I²C。
2. 等 5 秒，看 D3 橘燈用 1 秒漸亮、1.4 秒漸暗。D3 接 330 Ω 和 LED，亮度用來顯示 1027 馬達控制訊號。序列監控顯示角度、個人駝背百分比、PWM 和狀態（0 正常、1 計時、2 已提醒）。
3. 點左邊的 MPU6050，將 Z 軸加速度從 0.6 g 調到 0 g，等濾波後回正。再調回 0.6 g 重新觸發。用單軸調整是快速示範。需要符合靜止重力的輸入時，坐直設 Y=1、Z=0，駝背設 Y=0.8、Z=0.6。兩片設一樣可測挺背前傾。
4. 按 D2 會進行完整校正，先坐直約 4 秒，看到第一次短閃時把左片調回駝背，等兩次短閃後開始。若錯過時機，可停止再播放，回到預載示範。

## 實體背心

下載包中用 Arduino IDE 開啟 hardware/slouch_buddy_imu/slouch_buddy_imu.ino，同一資料夾需有 imu.h。實體版每次開機都會進行校正。Wokwi 資料夾的 sketch.ino 和 diagram.json 僅用於模擬。Wokwi 把 AD0 高電位接模擬 VCC，省略準位轉換器，實體腰部 AD0 請用 3.3V，依採購清單接線。D3 接 1027 模組訊號端，矽膠墊放在模組與內層布之間。電流、馬達起轉、矽膠手感及實穿表現須實測。

## 離線網頁維護

開發工作區在 Arduino電路 目錄內執行 `node build.mjs`，需要 Node 18 以上、Arduino CLI、Arduino AVR Boards 與 zip。建置從正式韌體產生 Wokwi 單檔、下載包及內嵌 Uno 韌體的 index.html。重新執行 `node test.mjs` 驗證暫存器、姿勢、PWM、重複提醒、20% 復位、故障與重校。若更新 Wokwi 範例，需另外儲存及同步分享連結。

離線版採用 [AVR8js](https://github.com/wokwi/avr8js) 0.21.1，MIT 授權內嵌於網頁。每 25 毫秒累計 D3 高電位時間，顯示最近 6 秒的占空比。模擬不包含類比電路、電源及衣物受力。
