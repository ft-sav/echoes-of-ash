import * as THREE from 'three';
import { WORLD_HALF } from './world.js';

export function createGameUI(drawStaticMinimap, { onSelectWeapon, onBuyItem, onCloseShop, onCreditsDone }) {
  const legacyHud = document.getElementById('hud');
  if (legacyHud) legacyHud.remove();

  const style = document.createElement('style');
  style.textContent = `
    #game-ui { position: fixed; inset: 0; z-index: 20; pointer-events: none; font-family: 'Crimson Pro', Georgia, serif; transition: opacity 0.3s ease; }
    #game-ui.ui-hidden { opacity: 0; }

    /* Zero-Lag Biome Atmosphere Edge Tint */
    #biome-atmo {
      position: fixed; inset: 0; pointer-events: none; z-index: 15;
      opacity: 0; transition: opacity 1.1s ease, box-shadow 1.1s ease;
    }
    #biome-atmo.caldera   { opacity: 1; box-shadow: inset 0 0 130px 24px rgba(255, 78, 22, 0.38); }
    #biome-atmo.swamp     { opacity: 1; box-shadow: inset 0 0 120px 22px rgba(68, 175, 92, 0.32); }
    #biome-atmo.snow      { opacity: 1; box-shadow: inset 0 0 110px 18px rgba(155, 220, 255, 0.24); }
    #biome-atmo.desert    { opacity: 1; box-shadow: inset 0 0 120px 20px rgba(215, 148, 52, 0.28); }
    #biome-atmo.jungle    { opacity: 1; box-shadow: inset 0 0 115px 18px rgba(28, 130, 72, 0.24); }
    #biome-atmo.deep-snow { opacity: 1; box-shadow: inset 0 0 140px 34px rgba(185, 236, 255, 0.44); }

    #boss-warning {
      display: none; margin-top: 6px; padding: 5px 14px;
      background: rgba(16, 6, 6, 0.92); border: 1px solid rgba(255, 95, 50, 0.8);
      font-family: 'Cinzel', Georgia, serif; font-size: 11.5px; font-weight: 700;
      letter-spacing: 1px; color: #ff8a5c; text-transform: uppercase;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.85);
    }
    #boss-warning.safe { border-color: rgba(102, 255, 195, 0.82); color: #66ffbb; }

    #damage-vignette {
      position: fixed; inset: 0; pointer-events: none; z-index: 18; opacity: 0;
      box-shadow: inset 0 0 110px 28px rgba(210, 28, 36, 0.85);
      transition: opacity 0.45s ease-out;
    }
    #damage-vignette.flash { opacity: 1; transition: opacity 0.04s ease-in; }

    #tension-vignette {
      position: fixed; inset: 0; pointer-events: none; z-index: 17; opacity: 0;
      box-shadow: inset 0 0 95px 24px rgba(102, 245, 225, 0.55);
      transition: opacity 0.08s linear;
    }
    #tension-vignette.maxed { box-shadow: inset 0 0 125px 34px rgba(255, 208, 102, 0.75); }

    /* Loading Overlay (Kept Hidden — Plain Black Boot Screen Used Instead) */
    #loading-screen {
      position: fixed; inset: 0; z-index: 75;
      display: none; flex-direction: column; justify-content: space-between;
      padding: 5.5vh 6vw 5.5vh 6vw;
      background: linear-gradient(180deg, rgba(4, 8, 12, 0.72) 0%, rgba(4, 8, 12, 0.08) 42%, rgba(4, 8, 12, 0.14) 64%, rgba(4, 8, 12, 0.92) 100%);
      pointer-events: none; transition: opacity 0.65s ease, visibility 0.65s ease;
    }
    #loading-screen.done { opacity: 0; visibility: hidden; pointer-events: none; }

    /* Area Banner & Boss Bar */
    #area-banner {
      position: fixed; top: 6.5vh; left: 50%; transform: translateX(-50%) translateY(-6px);
      text-align: center; opacity: 0; transition: opacity 0.75s ease, transform 0.75s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #area-banner.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    #area-name { font-family: 'Cinzel', Georgia, serif; font-size: clamp(20px, 2.3vw, 28px); font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase; color: #eaeff5; text-shadow: 0 3px 14px rgba(0,0,0,0.95); }
    #area-line { width: 190px; height: 1px; margin: 6px auto 5px auto; background: linear-gradient(90deg, rgba(200,220,235,0), rgba(200,220,235,0.65), rgba(200,220,235,0)); }
    #area-sub { font-size: 13px; letter-spacing: 0.8px; text-transform: uppercase; color: #9cb3c2; text-shadow: 0 2px 8px rgba(0,0,0,0.95); }

    #top-boss-bar { position: fixed; top: 4.5vh; left: 50%; transform: translateX(-50%); width: min(460px, 78vw); display: none; text-align: center; text-shadow: 0 2px 8px rgba(0,0,0,0.95); }
    #top-boss-name { font-family: 'Cinzel', Georgia, serif; font-size: 18px; font-weight: 700; letter-spacing: 1.2px; color: #f2e6d8; text-transform: uppercase; margin-bottom: 4px; }
    #top-boss-track { position: relative; height: 11px; background: rgba(6, 10, 14, 0.92); border: 1px solid rgba(255, 165, 110, 0.55); box-shadow: 0 4px 18px rgba(0,0,0,0.85); overflow: hidden; }
    #top-boss-chip { position: absolute; inset: 0 auto 0 0; width: 100%; background: #ffe7cf; transition: width 0.4s ease-out 0.18s; }
    #top-boss-fill { position: absolute; inset: 0 auto 0 0; width: 100%; background: linear-gradient(90deg, #b82c22, #ff6c2b); transition: width 0.12s ease-out; }
    #top-boss-phase { font-size: 13px; margin-top: 5px; letter-spacing: 0.5px; color: #ffcf87; text-transform: uppercase; font-weight: 600; }

    /* Left-Center Objective Panel */
    #story-banner {
      position: fixed; top: 50%; left: 22px; transform: translateY(-50%); max-width: 295px;
      background: linear-gradient(90deg, rgba(5, 9, 14, 0.9), rgba(5, 9, 14, 0.52));
      border-left: 3px solid #66ffee; padding: 11px 15px;
      font-size: 15px; line-height: 1.45; color: #dde9f2;
      box-shadow: 0 4px 20px rgba(0,0,0,0.55); display: none;
    }
    #story-banner .obj-tag { font-family: 'Cinzel', Georgia, serif; font-size: 10px; color: #84aac0; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 2px; }
    #story-banner b { font-family: 'Cinzel', Georgia, serif; display: block; font-size: 14px; color: #f5c97a; margin-bottom: 4px; }
    #story-banner .obj-sub { margin-top: 6px; padding-top: 5px; border-top: 1px solid rgba(150, 190, 210, 0.25); color: #77ffee; font-size: 13.5px; }

    /* Readable Combat Hint Card */
    #tutorial-hint {
      position: fixed; bottom: 156px; left: 50%; transform: translateX(-50%);
      max-width: 540px; width: 88%;
      background: rgba(5, 10, 16, 0.94);
      border: 1px solid rgba(245, 201, 122, 0.65);
      border-left: 4px solid #66ffee;
      padding: 12px 18px; text-align: center;
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.9);
      display: none;
    }
    #tutorial-hint .th-tag { font-family: 'Cinzel', Georgia, serif; font-size: 11px; letter-spacing: 2px; color: #f5c97a; margin-bottom: 4px; }
    #tutorial-hint .th-body { font-size: 16px; color: #ecf5fc; line-height: 1.45; }
    #tutorial-hint kbd {
      display: inline-block; padding: 1px 7px; margin: 0 2px;
      font-family: 'Cinzel', Georgia, serif; font-size: 11.5px; font-weight: 700;
      background: #66ffee; color: #061217; border-radius: 2px;
    }

    #interact-prompt {
      position: fixed; bottom: 114px; left: 50%; transform: translateX(-50%);
      background: rgba(6, 11, 16, 0.93); border: 1px solid rgba(115, 240, 225, 0.6);
      padding: 7px 16px; font-size: 14.5px; color: #e5f7ff; box-shadow: 0 4px 18px rgba(0,0,0,0.85); display: none;
    }
    #interact-prompt span { display: inline-block; padding: 1px 7px; margin-right: 8px; font-family: 'Cinzel', Georgia, serif; font-size: 12px; background: #66ffee; color: #081217; font-weight: 800; }

    #lock-reticle {
      position: fixed; left: 0; top: 0; z-index: 23; width: 34px; height: 34px; pointer-events: none;
      transform: translate(-50%, -50%); border: 2px solid #77ffee; border-radius: 50%;
      box-shadow: 0 0 12px rgba(102, 255, 238, 0.7); display: none; transition: transform 0.08s ease;
    }
    #lock-reticle::after { content: ''; position: absolute; inset: 12px; background: #ffcf66; border-radius: 50%; }

    /* Snow-Proof Bottom-Left Status Strip */
    #status-strip {
      position: fixed; bottom: 14px; left: 16px;
      display: flex; flex-direction: column; gap: 6px;
      background: linear-gradient(90deg, rgba(5, 9, 14, 0.88) 0%, rgba(5, 9, 14, 0.72) 82%, rgba(5, 9, 14, 0) 100%);
      padding: 10px 26px 10px 14px;
      border-left: 2px solid rgba(115, 240, 225, 0.5);
      text-shadow: 0 1px 4px rgba(0,0,0,0.95);
    }
    #hp-meta { font-family: 'Cinzel', Georgia, serif; display: flex; align-items: center; gap: 14px; font-size: 12px; font-weight: 700; color: #e2edf6; }
    #coin-num { color: #ffd466; }
    #weapon-tag { color: #82f0ff; }
    #hp-bar-outer { position: relative; width: 240px; height: 11px; background: rgba(6, 10, 14, 0.94); border: 1px solid rgba(175, 205, 225, 0.45); overflow: hidden; }
    #hp-bar-outer.shake { animation: hpShake 0.28s ease-out; }
    @keyframes hpShake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 45% { transform: translateX(6px); } 70% { transform: translateX(-4px); } 85% { transform: translateX(2px); } }
    #hp-chip { position: absolute; inset: 0 auto 0 0; width: 100%; background: #e6f0d5; transition: width 0.35s ease-out 0.22s; }
    #hp-fill { position: absolute; inset: 0 auto 0 0; width: 100%; background: linear-gradient(90deg, #2fb89a, #5ef2cc); transition: width 0.16s ease-out, background 0.25s ease; }
    #hp-fill.warn { background: linear-gradient(90deg, #cc8a24, #f5c34c); }
    #hp-fill.crit { background: linear-gradient(90deg, #b5242e, #ff4d57); animation: hpPulse 0.38s ease-in-out infinite alternate; }
    #hp-fill.regen { box-shadow: 0 0 12px rgba(100, 255, 210, 0.85); }
    @keyframes hpPulse { from { filter: brightness(0.85); } to { filter: brightness(1.35); } }
    #hp-flash { position: absolute; inset: 0; background: #fff; opacity: 0; transition: opacity 0.16s ease-out; }
    #hp-flash.pop { opacity: 0.9; transition: opacity 0.02s linear; }
    #key-hint { font-size: 13px; color: #c7d9e6; }

    #dialogue-box { position: fixed; bottom: 78px; left: 50%; transform: translateX(-50%); background: rgba(5, 9, 14, 0.92); border: 1px solid rgba(155, 195, 220, 0.35); padding: 10px 22px; font-size: 16px; color: #e8f1f8; max-width: 640px; width: 86%; text-align: center; display: none; }
    .float-num { position: fixed; left: 0; top: 0; z-index: 24; font-family: 'Cinzel', Georgia, serif; font-size: 15px; font-weight: 800; pointer-events: none; white-space: nowrap; text-shadow: 0 2px 6px rgba(0,0,0,0.95); display: none; }

    #defeat-banner { position: fixed; inset: 0; z-index: 52; display: flex; align-items: center; justify-content: center; flex-direction: column; background: rgba(12, 3, 5, 0.72); opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 0.45s ease, visibility 0.45s ease; }
    #defeat-banner.show { opacity: 1; visibility: visible; }
    #defeat-title { font-family: 'Cinzel', Georgia, serif; font-size: clamp(34px, 5vw, 56px); font-weight: 800; letter-spacing: 5px; color: #d9363e; text-shadow: 0 0 26px rgba(210, 30, 40, 0.8), 0 4px 14px #000; }
    #defeat-sub { margin-top: 10px; font-size: 17px; color: #d8c7c7; letter-spacing: 1px; }

    #showcase-overlay {
      position: fixed; inset: 0; z-index: 48; display: flex; flex-direction: column; justify-content: space-between; align-items: center;
      padding: 7vh 24px 6vh 24px; background: radial-gradient(circle at center, rgba(6, 12, 18, 0.18) 0%, rgba(3, 6, 10, 0.78) 72%);
      opacity: 0; visibility: hidden; pointer-events: none; cursor: pointer; transition: opacity 0.3s ease, visibility 0.3s ease;
    }
    #showcase-overlay.open { opacity: 1; visibility: visible; pointer-events: auto; }
    #sc-kicker { font-family: 'Cinzel', Georgia, serif; font-size: 12px; letter-spacing: 3px; color: #77ffee; text-transform: uppercase; }
    #sc-bottom { text-align: center; max-width: 520px; }
    #sc-title { font-family: 'Cinzel', Georgia, serif; font-size: clamp(24px, 3vw, 34px); font-weight: 800; color: #f7d286; text-shadow: 0 3px 16px #000; }
    #sc-desc { font-size: 17px; color: #d8e5f0; margin-top: 6px; text-shadow: 0 2px 8px #000; }
    #sc-click { margin-top: 16px; font-family: 'Cinzel', Georgia, serif; font-size: 11.5px; letter-spacing: 2px; color: #96b8cc; animation: hpPulse 0.9s ease-in-out infinite alternate; }

    /* Slow-Motion Radial Weapon Wheel [E] */
    #weapon-wheel {
      position: fixed; inset: 0; z-index: 42; display: flex; align-items: center; justify-content: center; flex-direction: column;
      background: radial-gradient(circle, rgba(8, 22, 34, 0.42) 0%, rgba(3, 8, 14, 0.76) 100%);
      opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 0.18s ease, visibility 0.18s ease;
    }
    #weapon-wheel.open { opacity: 1; visibility: visible; pointer-events: auto; }
    #ww-slowmo-tag { font-family: 'Cinzel', Georgia, serif; font-size: 11px; letter-spacing: 2.5px; color: #88f0ff; margin-bottom: 14px; text-shadow: 0 2px 8px #000; }
    #ww-ring {
      position: relative; width: 320px; height: 320px; border-radius: 50%;
      border: 1px solid rgba(155, 210, 235, 0.4); background: rgba(6, 11, 16, 0.76);
      box-shadow: 0 0 42px rgba(0,0,0,0.9), inset 0 0 28px rgba(102,255,238,0.1);
      transform: scale(0.84); transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #weapon-wheel.open #ww-ring { transform: scale(1); }
    #ww-center {
      position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: 122px; height: 122px; border-radius: 50%; background: rgba(4, 8, 12, 0.94); border: 1px solid rgba(140, 200, 225, 0.35);
      display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px; pointer-events: none;
    }
    #ww-center-name { font-family: 'Cinzel', Georgia, serif; font-size: 11.5px; font-weight: 700; color: #77ffee; }
    #ww-center-desc { font-size: 12px; color: #a7becc; margin-top: 4px; line-height: 1.25; }
    .ww-slot {
      position: absolute; width: 98px; height: 52px; transform: translate(-50%, -50%);
      background: rgba(10, 18, 25, 0.92); border: 1px solid rgba(150, 195, 220, 0.38);
      color: #d7e6f2; font-family: 'Cinzel', Georgia, serif; font-size: 10.5px; font-weight: 700;
      cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center;
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
    }
    .ww-slot small { font-family: 'Crimson Pro', Georgia, serif; font-size: 11px; font-weight: normal; color: #92adc0; margin-top: 1px; }
    .ww-slot:hover, .ww-slot.active { background: rgba(24, 58, 72, 0.96); border-color: #77ffee; color: #fff; transform: translate(-50%, -50%) scale(1.08); box-shadow: 0 0 14px rgba(102, 255, 238, 0.35); }

    /* Multi-Vendor Shop & Side-Quest Panel */
    #shop-overlay { position: fixed; inset: 0; z-index: 44; display: none; align-items: center; justify-content: center; background: rgba(4, 7, 11, 0.78); pointer-events: auto; }
    #shop-overlay.open { display: flex; }
    #shop-box { width: min(500px, 92vw); max-height: 82vh; overflow-y: auto; background: rgba(6, 11, 16, 0.96); border: 1px solid rgba(255, 195, 110, 0.45); padding: 20px 24px; box-shadow: 0 0 42px rgba(0,0,0,0.95); }
    #shop-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(180, 200, 220, 0.2); padding-bottom: 10px; margin-bottom: 14px; }
    #shop-title { font-family: 'Cinzel', Georgia, serif; font-size: 16px; font-weight: 700; color: #f2c879; }
    #shop-coins { font-family: 'Cinzel', Georgia, serif; font-size: 13px; color: #ffd466; font-weight: 700; }
    .shop-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 12px; margin-bottom: 8px; background: rgba(14, 22, 30, 0.85); border: 1px solid rgba(140, 180, 205, 0.25); }
    .shop-info b { font-family: 'Cinzel', Georgia, serif; display: block; font-size: 13px; color: #e2eef7; }
    .shop-info small { font-size: 13.5px; color: #9cb5c7; }
    .shop-btn { padding: 7px 13px; background: rgba(30, 68, 82, 0.9); border: 1px solid #66ffee; color: #e8fcff; font-family: 'Cinzel', Georgia, serif; font-size: 11px; cursor: pointer; white-space: nowrap; }
    .shop-btn.quest-btn { border-color: #f5c97a; background: rgba(66, 48, 20, 0.9); color: #ffe6a8; }
    .shop-btn:hover:not(:disabled) { background: #66ffee; color: #071217; }
    .shop-btn.quest-btn:hover:not(:disabled) { background: #f5c97a; color: #120c05; }
    .shop-btn:disabled { opacity: 0.45; cursor: default; border-color: #566875; }
    #shop-close { margin-top: 8px; width: 100%; padding: 8px; background: rgba(25, 32, 40, 0.9); border: 1px solid rgba(160, 185, 205, 0.35); color: #c5d4e0; font-family: 'Cinzel', Georgia, serif; font-size: 12px; cursor: pointer; }

    #minimap-wrap { position: fixed; top: 18px; right: 20px; background: rgba(5, 9, 14, 0.88); border: 1px solid rgba(165, 200, 220, 0.4); padding: 6px; box-shadow: 0 6px 24px rgba(0,0,0,0.85); pointer-events: auto; cursor: pointer; }
    #minimap-wrap:hover { border-color: #77ffee; }
    #minimap-frame { position: relative; width: 176px; height: 176px; overflow: hidden; }
    #minimap-canvas { display: block; width: 176px; height: 176px; }
    .mm-cardinal { position: absolute; font-family: 'Cinzel', Georgia, serif; font-size: 9px; font-weight: 700; color: #c7d9e8; text-shadow: 0 1px 4px #000; }
    .mm-n { top: 3px; left: 50%; transform: translateX(-50%); color: #ffbe66; }
    .mm-s { bottom: 3px; left: 50%; transform: translateX(-50%); }
    .mm-w { left: 4px; top: 50%; transform: translateY(-50%); }
    .mm-e { right: 4px; top: 50%; transform: translateY(-50%); }
    #minimap-label { font-family: 'Cinzel', Georgia, serif; display: flex; justify-content: space-between; font-size: 9.5px; color: #9ab2c4; margin-top: 5px; padding: 0 2px; }

    #fullmap-overlay { position: fixed; inset: 0; z-index: 40; display: none; align-items: center; justify-content: center; background: rgba(4, 7, 11, 0.84); pointer-events: auto; }
    #fullmap-overlay.open { display: flex; }
    #fullmap-box { background: rgba(6, 11, 16, 0.96); border: 1px solid rgba(165, 200, 220, 0.45); padding: 14px 18px; box-shadow: 0 0 48px rgba(0,0,0,0.95); text-align: center; }
    #fullmap-title { font-family: 'Cinzel', Georgia, serif; font-size: 13px; color: #dce8f2; margin-bottom: 10px; display: flex; justify-content: space-between; }
    #fullmap-canvas { display: block; width: min(72vh, 460px); height: min(72vh, 460px); border: 1px solid rgba(165,200,220,0.2); }
    #fullmap-legend { margin-top: 10px; font-size: 13px; color: #9db4c4; display: flex; justify-content: center; gap: 14px; flex-wrap: wrap; }

    #tv-ending { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; flex-direction: column; background: #000; pointer-events: auto; cursor: pointer; }
    #tv-ending.active { display: flex; }
    #tv-flash-bar { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); height: 100vh; background: #e8f4ff; opacity: 0; pointer-events: none; }
    #tv-ending.shutoff #tv-flash-bar { animation: crtOff 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
    @keyframes crtOff { 0% { height: 100vh; width: 100vw; left: 0; opacity: 0.92; } 45% { height: 4px; width: 100vw; left: 0; opacity: 1; } 80% { height: 3px; width: 14px; left: calc(50% - 7px); opacity: 0.95; } 100% { height: 0px; width: 0px; left: 50%; opacity: 0; } }
    #credits-card { opacity: 0; text-align: center; color: #d8e5f0; max-width: 520px; padding: 24px; transition: opacity 0.9s ease; }
    #credits-card.show { opacity: 1; }
    #credits-card h1 { font-family: 'Cinzel', Georgia, serif; font-size: 36px; letter-spacing: 3px; color: #f5d287; margin: 0 0 8px 0; }
    #credits-card .cr-sub { font-size: 15px; color: #8aa5b8; margin-bottom: 24px; }
    #credits-card .cr-line { font-size: 17px; margin: 10px 0; color: #dce7f0; }
    #credits-card .cr-line span { font-family: 'Cinzel', Georgia, serif; display: block; font-size: 10.5px; color: #7e97aa; margin-bottom: 2px; }
    #credits-continue { margin-top: 28px; font-family: 'Cinzel', Georgia, serif; font-size: 12px; color: #77ffee; animation: hpPulse 0.9s ease-in-out infinite alternate; }
  `;
  document.head.appendChild(style);

  const loadEl = document.createElement('div');
  loadEl.id = 'loading-screen';
  loadEl.className = 'done';
  loadEl.style.display = 'none';
  loadEl.innerHTML = `
    <div id="load-top">
      <div id="load-brand">ECHOES OF ASH</div>
      <div id="load-skip">[ CLICK TO SKIP ]</div>
    </div>
    <div id="load-bottom">
      <div id="load-kicker">ENTERING THE VALLEY</div>
      <div id="load-slide-title">SHIVERPEAK SANCTUM</div>
      <div id="load-slide-desc">The Frostbound Sovereign guards the frozen northern highlands.</div>
      <div id="load-bar-track"><div id="load-bar-fill"></div></div>
    </div>
  `;
  document.body.appendChild(loadEl);

  const loadKicker = loadEl.querySelector('#load-kicker');
  const loadTitle = loadEl.querySelector('#load-slide-title');
  const loadDesc = loadEl.querySelector('#load-slide-desc');
  const loadFill = loadEl.querySelector('#load-bar-fill');
  const loadSkip = loadEl.querySelector('#load-skip');

  const root = document.createElement('div');
  root.id = 'game-ui';
  root.className = 'ui-hidden';
  root.innerHTML = `
    <div id="biome-atmo"></div>
    <div id="damage-vignette"></div>
    <div id="tension-vignette"></div>
    <div id="area-banner"><div id="area-name"></div><div id="area-line"></div><div id="area-sub"></div></div>
    <div id="top-boss-bar"><div id="top-boss-name"></div><div id="top-boss-track"><div id="top-boss-chip"></div><div id="top-boss-fill"></div></div><div id="top-boss-phase"></div><div id="boss-warning"></div></div>
    <div id="story-banner"></div>
    <div id="lock-reticle"></div>
    <div id="tutorial-hint"><div class="th-tag" id="th-tag">COMBAT HINT</div><div class="th-body" id="th-body"></div></div>
    <div id="interact-prompt"><span>T</span><b id="interact-text">INTERACT</b></div>
    <div id="minimap-wrap" title="Click or press [M] for Full Map">
      <div id="minimap-frame">
        <canvas id="minimap-canvas" width="176" height="176"></canvas>
        <span class="mm-cardinal mm-n">N</span><span class="mm-cardinal mm-s">S</span>
        <span class="mm-cardinal mm-w">W</span><span class="mm-cardinal mm-e">E</span>
      </div>
      <div id="minimap-label"><span id="mm-region">MEADOW</span><span style="color:#66ffee;">[M] MAP</span></div>
    </div>
    <div id="fullmap-overlay">
      <div id="fullmap-box">
        <div id="fullmap-title"><span>VALLEY CARTOGRAPHY</span><span style="font-size:11px;color:#8aa4b8;">[M] CLOSE</span></div>
        <canvas id="fullmap-canvas" width="360" height="360"></canvas>
        <div id="fullmap-legend">
          <span style="color:#66ffee;">&#9650; You</span>
          <span style="color:#d4e2f0;">&#9632; Horse</span>
          <span style="color:#ffe07d;">&#9678; Quest / Relic</span>
          <span style="color:#55ff66;">&#9632; Foe</span>
          <span style="color:#ff5522;">&#9632; Boss</span>
        </div>
      </div>
    </div>
    <div id="weapon-wheel">
      <div id="ww-slowmo-tag">TIME SLOWED &mdash; SELECT WEAPON</div>
      <div id="ww-ring">
        <div id="ww-center">
          <div id="ww-center-name">ARSENAL</div>
          <div id="ww-center-desc">Click a weapon or release [E]</div>
        </div>
      </div>
    </div>
    <div id="shop-overlay">
      <div id="shop-box">
        <div id="shop-head"><div id="shop-title">VILLAGE MERCHANT</div><div id="shop-coins">0 COINS</div></div>
        <div id="shop-items"></div>
        <button id="shop-close" type="button">LEAVE [ESC]</button>
      </div>
    </div>
    <div id="showcase-overlay">
      <div id="sc-kicker">NEW EQUIPMENT ACQUIRED</div>
      <div id="sc-bottom"><div id="sc-title"></div><div id="sc-desc"></div><div id="sc-click">[ CLICK ANYWHERE TO CONTINUE ]</div></div>
    </div>
    <div id="defeat-banner"><div id="defeat-title">YOU WERE DEFEATED</div><div id="defeat-sub">Returning to retry...</div></div>
    <div id="status-strip">
      <div id="hp-meta"><span id="hp-num">HP 100/100</span><span id="coin-num">0 COINS</span><span id="weapon-tag">UNARMED</span></div>
      <div id="hp-bar-outer"><div id="hp-chip"></div><div id="hp-fill"></div><div id="hp-flash"></div></div>
      <div id="key-hint"></div>
    </div>
    <div id="dialogue-box"></div>
    <div id="tv-ending">
      <div id="tv-flash-bar"></div>
      <div id="credits-card">
        <h1>ECHOES OF ASH</h1>
        <div class="cr-sub">THE VALLEY STANDS FREE</div>
        <div class="cr-line"><span>CREATED BY</span>Savanth</div>
        <div class="cr-line"><span>ENGINE &amp; GRAPHICS</span>Three.js &middot; Custom ASCII Post-Processing &middot; Procedural 3D</div>
        <div id="credits-stats" class="cr-line"></div>
        <div id="credits-continue">[ CLICK ANYWHERE TO CONTINUE INTO FREE ROAM ]</div>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const biomeAtmoEl = root.querySelector('#biome-atmo');
  const dmgVig = root.querySelector('#damage-vignette');
  const tensionVig = root.querySelector('#tension-vignette');
  const areaBanner = root.querySelector('#area-banner');
  const areaNameEl = root.querySelector('#area-name');
  const areaSubEl = root.querySelector('#area-sub');
  const topBossBar = root.querySelector('#top-boss-bar');
  const topBossName = root.querySelector('#top-boss-name');
  const topBossFill = root.querySelector('#top-boss-fill');
  const topBossChip = root.querySelector('#top-boss-chip');
  const topBossPhase = root.querySelector('#top-boss-phase');
  const bossWarningEl = root.querySelector('#boss-warning');
  const storyBanner = root.querySelector('#story-banner');
  const tutHintEl = root.querySelector('#tutorial-hint');
  const thTag = root.querySelector('#th-tag');
  const thBody = root.querySelector('#th-body');
  const interactPrompt = root.querySelector('#interact-prompt');
  const interactText = root.querySelector('#interact-text');
  const lockReticle = root.querySelector('#lock-reticle');
  const hpOuter = root.querySelector('#hp-bar-outer');
  const hpFill = root.querySelector('#hp-fill');
  const hpChip = root.querySelector('#hp-chip');
  const hpFlash = root.querySelector('#hp-flash');
  const hpNum = root.querySelector('#hp-num');
  const coinNum = root.querySelector('#coin-num');
  const weaponTag = root.querySelector('#weapon-tag');
  const keyHintEl = root.querySelector('#key-hint');
  const dlgBox = root.querySelector('#dialogue-box');
  const mmLabel = root.querySelector('#mm-region');
  const mmCanvas = root.querySelector('#minimap-canvas');
  const mmCtx = mmCanvas.getContext('2d');
  const fullOverlay = root.querySelector('#fullmap-overlay');
  const fullCanvas = root.querySelector('#fullmap-canvas');
  const fullCtx = fullCanvas.getContext('2d');
  const wwOverlay = root.querySelector('#weapon-wheel');
  const wwRing = root.querySelector('#ww-ring');
  const wwCenterName = root.querySelector('#ww-center-name');
  const wwCenterDesc = root.querySelector('#ww-center-desc');
  const shopOverlay = root.querySelector('#shop-overlay');
  const shopTitleEl = root.querySelector('#shop-title');
  const shopCoins = root.querySelector('#shop-coins');
  const shopItemsEl = root.querySelector('#shop-items');
  const showcaseOverlay = root.querySelector('#showcase-overlay');
  const scTitle = root.querySelector('#sc-title');
  const scDesc = root.querySelector('#sc-desc');
  const defeatBanner = root.querySelector('#defeat-banner');
  const defeatSub = root.querySelector('#defeat-sub');
  const tvEnding = root.querySelector('#tv-ending');
  const creditsCard = root.querySelector('#credits-card');
  const creditsStats = root.querySelector('#credits-stats');

  let skipLoadingCb = null;
  loadEl.addEventListener('click', () => { if (skipLoadingCb) skipLoadingCb(); });
  function updateLoadingScreen({ kicker, title, desc, pct, canSkip }) {
    loadKicker.textContent = kicker;
    loadTitle.textContent = title;
    loadDesc.textContent = desc;
    loadFill.style.width = `${Math.min(100, pct * 100).toFixed(1)}%`;
    loadSkip.classList.toggle('ready', Boolean(canSkip));
  }
  function hideLoadingScreen() {
    loadEl.classList.add('done');
    loadEl.style.display = 'none';
  }
  function setLoadingSkipHandler(cb) { skipLoadingCb = cb; }

  let currentAtmo = '';
  function setBiomeAtmosphere(name) {
    if (name === currentAtmo) return;
    currentAtmo = name;
    biomeAtmoEl.className = name || '';
  }

  let tutTimer = 0;
  function showTutorialHint(tag, htmlBody, duration = 9.0) {
    thTag.textContent = tag;
    thBody.innerHTML = htmlBody;
    tutHintEl.style.display = 'block';
    tutTimer = duration;
  }
  function hideTutorialHint() { tutTimer = 0; tutHintEl.style.display = 'none'; }

  const floatPool = Array.from({ length: 20 }, () => {
    const el = document.createElement('div');
    el.className = 'float-num';
    root.appendChild(el);
    return { el, active: false, worldPos: new THREE.Vector3(), life: 0, maxLife: 0.8, rise: 0 };
  });
  let floatCursor = 0;
  const _proj = new THREE.Vector3();

  function spawnFloatText(pos, text, color = '#ffe066', big = false) {
    const slot = floatPool[floatCursor];
    floatCursor = (floatCursor + 1) % floatPool.length;
    slot.active = true;
    slot.worldPos.set(pos.x + (Math.random() - 0.5) * 0.6, pos.y + 2.1, pos.z);
    slot.life = slot.maxLife = 0.85;
    slot.rise = 0;
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.fontSize = big ? '18px' : '14px';
    slot.el.style.display = 'block';
  }

  function updateFloatTexts(dt, camera) {
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = 0; i < floatPool.length; i++) {
      const f = floatPool[i];
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      f.rise += dt * 1.45;
      _proj.set(f.worldPos.x, f.worldPos.y + f.rise, f.worldPos.z).project(camera);
      if (_proj.z > 1) {
        f.el.style.display = 'none';
        continue;
      }
      f.el.style.display = 'block';
      f.el.style.opacity = Math.min(1, (f.life / f.maxLife) * 1.4).toFixed(2);
      f.el.style.transform = `translate(${Math.round((_proj.x * 0.5 + 0.5) * w)}px, ${Math.round((-_proj.y * 0.5 + 0.5) * h)}px) translate(-50%, -50%)`;
    }
  }

  function updateLockReticle(targetPos, camera, chargeRatio) {
    if (targetPos) {
      _proj.set(targetPos.x, targetPos.y + 1.5, targetPos.z).project(camera);
      if (_proj.z <= 1) {
        lockReticle.style.display = 'block';
        lockReticle.style.left = `${Math.round((_proj.x * 0.5 + 0.5) * window.innerWidth)}px`;
        lockReticle.style.top = `${Math.round((-_proj.y * 0.5 + 0.5) * window.innerHeight)}px`;
        lockReticle.style.transform = `translate(-50%, -50%) scale(${(1.25 - Math.min(1, chargeRatio) * 0.4).toFixed(2)})`;
      } else {
        lockReticle.style.display = 'none';
      }
    } else {
      lockReticle.style.display = 'none';
    }
    tensionVig.style.opacity = chargeRatio > 0 ? Math.min(0.9, chargeRatio * 0.85).toFixed(2) : '0';
    tensionVig.classList.toggle('maxed', chargeRatio >= 0.96);
  }

  let showcaseOpen = false, showcaseDismissCb = null;
  function openShowcase(title, desc, onDismiss) {
    showcaseOpen = true;
    showcaseDismissCb = onDismiss || null;
    scTitle.textContent = title;
    scDesc.textContent = desc;
    showcaseOverlay.classList.add('open');
  }
  function closeShowcase() {
    if (!showcaseOpen) return;
    showcaseOpen = false;
    showcaseOverlay.classList.remove('open');
    const cb = showcaseDismissCb;
    showcaseDismissCb = null;
    if (cb) cb();
  }
  showcaseOverlay.addEventListener('click', (e) => { e.stopPropagation(); closeShowcase(); });

  function showDefeatBanner(subText, duration = 2200) {
    defeatSub.textContent = subText || 'Returning to retry...';
    defeatBanner.classList.add('show');
    setTimeout(() => defeatBanner.classList.remove('show'), duration);
  }

  let wheelOpen = false, hoveredWeaponId = null;
  function openWeaponWheel(weaponsList, currentId) {
    wheelOpen = true;
    hoveredWeaponId = currentId;
    wwRing.querySelectorAll('.ww-slot').forEach((n) => n.remove());
    const count = weaponsList.length;
    if (count === 0) {
      wwCenterName.textContent = 'UNARMED';
      wwCenterDesc.textContent = 'Find weapons first';
    } else {
      weaponsList.forEach((w, idx) => {
        const ang = (idx / count) * Math.PI * 2 - Math.PI / 2;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ww-slot${w.id === currentId ? ' active' : ''}`;
        btn.style.left = `${160 + Math.cos(ang) * 116}px`;
        btn.style.top = `${160 + Math.sin(ang) * 116}px`;
        btn.innerHTML = `${w.short}<small>${w.tag}</small>`;
        btn.addEventListener('mouseenter', () => {
          hoveredWeaponId = w.id;
          wwCenterName.textContent = w.name;
          wwCenterDesc.textContent = w.desc;
        });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectWeapon(w.id);
          closeWeaponWheel(false);
        });
        wwRing.appendChild(btn);
        if (w.id === currentId) {
          wwCenterName.textContent = w.name;
          wwCenterDesc.textContent = w.desc;
        }
      });
    }
    wwOverlay.classList.add('open');
  }
  function closeWeaponWheel(commitHovered = true) {
    if (!wheelOpen) return;
    wheelOpen = false;
    wwOverlay.classList.remove('open');
    if (commitHovered && hoveredWeaponId) onSelectWeapon(hoveredWeaponId);
  }

  let shopOpen = false;
  function openShop(coins, items, title = 'ASHENBROOK BLACKSMITH') {
    shopOpen = true;
    shopTitleEl.textContent = title;
    shopCoins.textContent = `${coins} COINS`;
    shopItemsEl.innerHTML = '';
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'shop-row';
      const isQuest = Boolean(it.isQuest);
      const disabled = Boolean(it.disabled) || (!isQuest && (it.owned || coins < it.cost));
      const label = it.btnLabel || (it.owned ? 'OWNED' : `${it.cost} COINS`);
      row.innerHTML = `<div class="shop-info"><b>${it.name}</b><small>${it.desc}</small></div><button class="shop-btn${isQuest ? ' quest-btn' : ''}" type="button" ${disabled ? 'disabled' : ''}>${label}</button>`;
      row.querySelector('.shop-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        onBuyItem(it.id);
      });
      shopItemsEl.appendChild(row);
    });
    shopOverlay.classList.add('open');
  }
  function closeShop() {
    if (!shopOpen) return;
    shopOpen = false;
    shopOverlay.classList.remove('open');
    onCloseShop();
  }
  root.querySelector('#shop-close').addEventListener('click', (e) => { e.stopPropagation(); closeShop(); });

  let creditsActive = false, creditsCanClick = false;
  function playEndingCredits(statsText) {
    creditsActive = true;
    creditsCanClick = false;
    creditsStats.innerHTML = `<span>YOUR JOURNEY</span>${statsText}`;
    creditsCard.classList.remove('show');
    tvEnding.classList.remove('shutoff');
    tvEnding.classList.add('active');
    void tvEnding.offsetWidth;
    tvEnding.classList.add('shutoff');
    setTimeout(() => {
      creditsCard.classList.add('show');
      creditsCanClick = true;
    }, 850);
  }
  tvEnding.addEventListener('click', () => {
    if (!creditsActive || !creditsCanClick) return;
    creditsActive = false;
    tvEnding.classList.remove('active', 'shutoff');
    creditsCard.classList.remove('show');
    onCreditsDone();
  });

  function triggerDamageUI() {
    dmgVig.classList.add('flash');
    setTimeout(() => dmgVig.classList.remove('flash'), 80);
    hpOuter.classList.remove('shake');
    void hpOuter.offsetWidth;
    hpOuter.classList.add('shake');
    hpFlash.classList.add('pop');
    setTimeout(() => hpFlash.classList.remove('pop'), 65);
  }
  function triggerHealFlash() {
    hpFlash.classList.add('pop');
    setTimeout(() => hpFlash.classList.remove('pop'), 90);
  }

  const BASE_SIZE = 360, MINI_SIZE = 176;
  const staticMap = document.createElement('canvas');
  staticMap.width = BASE_SIZE;
  staticMap.height = BASE_SIZE;
  drawStaticMinimap(staticMap.getContext('2d'), BASE_SIZE);

  let fullMapOpen = false, currentAreaId = '', areaHideTimeout = null, dlgTimer = 0;
  function toggleFullMap(force) {
    fullMapOpen = typeof force === 'boolean' ? force : !fullMapOpen;
    fullOverlay.classList.toggle('open', fullMapOpen);
  }
  root.querySelector('#minimap-wrap').addEventListener('click', (e) => { e.stopPropagation(); toggleFullMap(); });
  fullOverlay.addEventListener('click', () => toggleFullMap(false));
  window.addEventListener('keydown', (e) => {
    if (root.classList.contains('ui-hidden') || creditsActive || showcaseOpen) return;
    if (e.code === 'KeyM' && !shopOpen && !wheelOpen) toggleFullMap();
    if (e.code === 'Escape' && fullMapOpen) toggleFullMap(false);
  });

  function setVisible(show) {
    root.classList.toggle('ui-hidden', !show);
    if (!show) {
      toggleFullMap(false);
      closeWeaponWheel(false);
      if (shopOpen) closeShop();
    }
  }

  function updateArea(area, bossShowing) {
    if (!area || area.id === currentAreaId) return;
    currentAreaId = area.id;
    mmLabel.textContent = area.name.split(' ')[0];
    if (bossShowing) return;
    areaNameEl.textContent = area.name;
    areaSubEl.textContent = area.sub;
    areaBanner.classList.remove('show');
    void areaBanner.offsetWidth;
    areaBanner.classList.add('show');
    if (areaHideTimeout) clearTimeout(areaHideTimeout);
    areaHideTimeout = setTimeout(() => areaBanner.classList.remove('show'), 2600);
  }

  function setBossBar(bossData) {
    if (bossData && bossData.hp > 0) {
      areaBanner.classList.remove('show');
      topBossBar.style.display = 'block';
      topBossName.textContent = bossData.name;
      const pct = Math.max(0, (bossData.hp / bossData.maxHp) * 100);
      topBossFill.style.width = `${pct.toFixed(1)}%`;
      topBossChip.style.width = `${pct.toFixed(1)}%`;
      topBossPhase.textContent = bossData.phaseHint || '';
      topBossPhase.style.color = bossData.vulnerable ? '#66ffbb' : '#ffba73';
    } else {
      topBossBar.style.display = 'none';
      bossWarningEl.style.display = 'none';
    }
  }

  function setBossWarning(text, isSafe = false) {
    if (!text) {
      bossWarningEl.style.display = 'none';
      return;
    }
    bossWarningEl.textContent = text;
    bossWarningEl.classList.toggle('safe', Boolean(isSafe));
    bossWarningEl.style.display = 'inline-block';
  }

  function setInteract(text) {
    if (text) {
      interactText.textContent = text;
      interactPrompt.style.display = 'block';
    } else {
      interactPrompt.style.display = 'none';
    }
  }

  function setObjective(title, body, subLabel = '') {
    if (!title) {
      storyBanner.style.display = 'none';
      return;
    }
    storyBanner.innerHTML = `<div class="obj-tag">OBJECTIVE</div><b>${title}</b><div>${body}</div>${subLabel ? `<div class="obj-sub">${subLabel}</div>` : ''}`;
    storyBanner.style.display = 'block';
  }

  function showDialogue(text, duration = 5.0) {
    dlgBox.textContent = text;
    dlgBox.style.display = 'block';
    dlgTimer = duration;
  }

  function tickDialogue(dt) {
    if (dlgTimer > 0) {
      dlgTimer -= dt;
      if (dlgTimer <= 0) dlgBox.style.display = 'none';
    }
    if (tutTimer > 0) {
      tutTimer -= dt;
      if (tutTimer <= 0) tutHintEl.style.display = 'none';
    }
  }

  function updateStatus({ hp, maxHp, coins, weaponLabel, isRegening, horseAvailable }) {
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    hpFill.style.width = `${pct.toFixed(1)}%`;
    hpChip.style.width = `${pct.toFixed(1)}%`;
    hpFill.classList.toggle('crit', pct <= 30);
    hpFill.classList.toggle('warn', pct > 30 && pct <= 60);
    hpFill.classList.toggle('regen', Boolean(isRegening));
    hpNum.textContent = `HP ${Math.ceil(hp)}/${maxHp}`;
    coinNum.textContent = `${coins} COINS`;
    weaponTag.textContent = weaponLabel;
    const horseBit = horseAvailable ? ' &middot; [R] Horse' : '';
    keyHintEl.innerHTML = `[LMB] Melee &middot; [SPACE/RMB] Charge Bow &middot; [E] Slow-Mo Wheel &middot; [T] Interact${horseBit} &middot; [ESC] Menu`;
  }

  function drawEntityMarkers(ctx, toXY, { playerPos, playerYaw, horsePos, isMounted, horseAvailable, mobs, activeBoss, objectivePos, relics }, scale = 1) {
    if (relics) {
      relics.forEach((rl) => {
        if (rl.collected || !rl.group.visible) return;
        const [rx, ry] = toXY(rl.pos.x, rl.pos.z);
        ctx.fillStyle = '#ffe07d';
        ctx.beginPath();
        ctx.arc(rx, ry, 3 * scale, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    if (objectivePos) {
      const [ox, oy] = toXY(objectivePos.x, objectivePos.z);
      ctx.strokeStyle = '#ffe07d';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.arc(ox, oy, 6 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffe07d';
      ctx.fillRect(ox - 1.5 * scale, oy - 1.5 * scale, 3 * scale, 3 * scale);
    }
    ctx.fillStyle = '#55ff66';
    mobs.forEach((m) => {
      if (!m.group.visible || m.hp <= 0) return;
      const [sx, sy] = toXY(m.group.position.x, m.group.position.z);
      ctx.fillRect(sx - 2 * scale, sy - 2 * scale, 4 * scale, 4 * scale);
    });
    if (activeBoss && activeBoss.group.visible && activeBoss.hp > 0) {
      const [bx, by] = toXY(activeBoss.group.position.x, activeBoss.group.position.z);
      ctx.fillStyle = '#ff5522';
      ctx.fillRect(bx - 3 * scale, by - 3 * scale, 6 * scale, 6 * scale);
    }
    if (horseAvailable && !isMounted) {
      const [hx, hy] = toXY(horsePos.x, horsePos.z);
      ctx.fillStyle = '#e8f1fa';
      ctx.fillRect(hx - 2.2 * scale, hy - 2.2 * scale, 4.4 * scale, 4.4 * scale);
    }
    const [px, py] = toXY(playerPos.x, playerPos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(Math.sin(playerYaw), -Math.cos(playerYaw)));
    ctx.fillStyle = '#66ffee';
    ctx.beginPath();
    ctx.moveTo(0, -6 * scale);
    ctx.lineTo(4 * scale, 4.5 * scale);
    ctx.lineTo(0, 2 * scale);
    ctx.lineTo(-4 * scale, 4.5 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function updateMinimap(data) {
    const span = WORLD_HALF * 2, viewUnits = 120, viewPx = (viewUnits / span) * BASE_SIZE;
    const cx = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, data.playerPos.x));
    const cz = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, data.playerPos.z));
    const sx = Math.max(0, Math.min(BASE_SIZE - viewPx, ((cx + WORLD_HALF) / span) * BASE_SIZE - viewPx / 2));
    const sy = Math.max(0, Math.min(BASE_SIZE - viewPx, ((cz + WORLD_HALF) / span) * BASE_SIZE - viewPx / 2));

    mmCtx.drawImage(staticMap, sx, sy, viewPx, viewPx, 0, 0, MINI_SIZE, MINI_SIZE);
    const toMini = (wx, wz) => [
      ((((wx + WORLD_HALF) / span) * BASE_SIZE - sx) / viewPx) * MINI_SIZE,
      ((((wz + WORLD_HALF) / span) * BASE_SIZE - sy) / viewPx) * MINI_SIZE,
    ];
    drawEntityMarkers(mmCtx, toMini, data, 1.0);

    if (fullMapOpen) {
      fullCtx.drawImage(staticMap, 0, 0);
      drawEntityMarkers(
        fullCtx,
        (wx, wz) => [((wx + WORLD_HALF) / span) * BASE_SIZE, ((wz + WORLD_HALF) / span) * BASE_SIZE],
        data,
        1.35
      );
    }
  }

  return {
    setVisible,
    updateArea,
    resetArea() { currentAreaId = ''; areaBanner.classList.remove('show'); },
    setBossBar,
    setBossWarning,
    setInteract,
    setObjective,
    showDialogue,
    tickDialogue,
    showTutorialHint,
    hideTutorialHint,
    setBiomeAtmosphere,
    updateLoadingScreen,
    hideLoadingScreen,
    setLoadingSkipHandler,
    updateStatus,
    updateMinimap,
    spawnFloatText,
    updateFloatTexts,
    updateLockReticle,
    triggerDamageUI,
    triggerHealFlash,
    openWeaponWheel,
    closeWeaponWheel,
    openShop,
    closeShop,
    openShowcase,
    closeShowcase,
    showDefeatBanner,
    playEndingCredits,
    isBlockingInput() { return shopOpen || fullMapOpen || creditsActive || showcaseOpen; },
    isShopOpen() { return shopOpen; },
    isWheelOpen() { return wheelOpen; },
    isShowcaseOpen() { return showcaseOpen; },
  };
}