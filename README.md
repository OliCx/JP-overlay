# JP game overlay (Windows)

## Setup
Needs Python 3.10+, Node.js and Git. In this folder:

    pip install -r requirements.txt
    npm install

Get an Electron-compatible Yomitan (the store version fails in Electron):

    git clone --filter=blob:none --sparse https://github.com/bpwhelan/GameSentenceMiner.git gsm
    cd gsm
    git sparse-checkout set GSM_Overlay/yomitan
    git checkout bb62e5b799ce0b02662d3b92964bc6d784916945
    cd ..
    xcopy /E /I gsm\GSM_Overlay\yomitan yomitan

Run with `npm start`. The first run downloads the OCR model.

## First run
1. Drag a box around the game's text.
2. Press Ctrl+Alt+Y. Import your dictionaries (or your browser Yomitan settings export).
3. In Yomitan, set the scan modifier key to **none**. The overlay handles the hold key itself.

## Keys
Hold `hold_key` and hover to look up. Ctrl+Alt+R new box, Ctrl+Alt+C reload config, Ctrl+Alt+Q quit.

## config.json (edit, then Ctrl+Alt+C)
- hold_key: shift, ctrl, alt, mouse3, mouse4, mouse5, f8
- interval_ms: how often the box is checked (higher = lighter)
- rescan_only_on_change: OCR only when edges in the box change
- change_threshold: raise if animated backgrounds cause rescans; lower if new lines are missed
- upscale / smooth: for small pixel fonts try 2, with smooth true or false
- show_text: true shows what the OCR read, for troubleshooting

## Limits
Primary monitor only. Use borderless or windowed mode, not exclusive fullscreen.
Horizontal text only. Some anti-cheat games dislike overlays.
