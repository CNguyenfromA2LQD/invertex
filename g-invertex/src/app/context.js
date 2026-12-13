// Các đối tượng dùng chung của ứng dụng, tạo một lần lúc khởi động (main.js gọi __init đầu tiên).
//   canvas, ctx — vùng vẽ chính
//   engine      — lõi hình học (DAG + Undo/Redo)
//   camera      — khung nhìn (toạ độ thế giới ↔ màn hình)
//   scheduler   — bộ hẹn vẽ lại (requestRender)
import { state } from './state.js';
import { emit } from './events.js';
import { GeometryEngine } from '../core/engine.js';
import { Camera, RenderScheduler } from '../render/camera-scheduler.js';
import { renderCanvas } from '../render/renderer.js';

export let canvas;
export let ctx;
export let engine;
export let camera;
export let scheduler;

export function __init() {
  canvas = document.getElementById('geoCanvas');
  ctx = canvas.getContext('2d');
  engine = new GeometryEngine();
  camera = new Camera();
  scheduler = new RenderScheduler(() => { renderCanvas(); emit('frame:rendered'); }, (active) => {
    const dot = document.getElementById('fpsDot');
    const txt = document.getElementById('fpsStatus');
    dot.style.background = active ? '#1d4ed8' : '#15803d';
    txt.textContent = active ? `${state.targetFps}fps · Active` : `${state.targetFps}fps · Idle (0% CPU)`;
  });
}
