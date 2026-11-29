# Wusper Dynamic

即時音訊波紋與律動視覺化工作室 — 掛載於 [dynamic.wusper.com](https://dynamic.wusper.com)

Real-time audio visualizer & video exporter with a modern monochrome streamlined UI, powered by Web Audio API, HTML5 Canvas, and MediaRecorder.

## 功能特色 (Features)

- **現代黑白平面流線體 UI**：高對比黑白極簡設計、每個項目與按鈕皆配專屬向量圖示、支援深色／淺色黑白主題切換與無干擾全螢幕模式。
- **多元音源輸入**：
  - **即時麥克風**：支援裝置切換、降噪／回音消除／自動增益開關與即時音量／節拍監測。
  - **匯入音訊檔**：支援拖放或選取 MP3、WAV、OGG、FLAC、M4A 等格式，具備播放進度條、循環、倍速與音量控制。
  - **內建示範音源**：一鍵啟動程式化合成節拍，免麥克風或檔案即可立即預覽所有形態與參數。
- **12 種即時律動形態**：
  1. 放射環形 (Radial Bars)
  2. 有機液態球 (Liquid Orb)
  3. 同心波紋 (Concentric Ripples)
  4. 雙向對稱柱 (Mirrored Bars)
  5. 流線波形 (Streamline Wave)
  6. 極座標花瓣 (Polar Mandala)
  7. 引力粒子星雲 (Particle Field)
  8. 3D 透視地形 (3D Terrain Grid)
  9. DNA 雙螺旋 (Helix Ribbon)
  10. 李薩如示波器 (Lissajous Scope)
  11. 幾何隧道 (Geometry Tunnel)
  12. 點陣矩陣 (Dot Matrix)
- **豐富控制項與雜項**：對稱鏡像、繪製風格（填滿／線框／混合／點狀）、FFT 解析度、低／中／高頻權重、靈敏度、平滑度、節拍脈衝、旋轉速度、殘影軌跡、發光強度、色彩主題與自訂色盤、自訂中心 Logo 與背景圖片、畫面 HUD 標題疊加、預設配置、隨機靈感、JSON 設定匯出匯入與 PNG 高清截圖。
- **影片錄製與匯出**：
  - **匯出影片（音訊檔來源適用）**：依指定解析度（720p / 1080p / 1:1 / 9:16 直式短影音 / 4K）、幀率與位元率同步渲染音畫並匯出影片檔。
  - **開始錄製 / 結束錄製並匯出（麥克風來源適用）**：即時同步錄製麥克風音訊與律動畫面，結束後立即下載影片。

## 本機執行 (Local Development)

本專案為零依賴純前端靜態網頁，直接以任意靜態伺服器啟動即可：

```bash
npx serve .
# 或
python3 -m http.server 8080
```

## License

MIT License © 2026 Wusper
