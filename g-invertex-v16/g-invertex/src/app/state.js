// Trạng thái dùng chung giữa các module (những biến mà nhiều module cùng gán lại).
// Giá trị ban đầu do module sở hữu gán; xem chú thích từng khoá.
export const state = {
  activeInkStroke: undefined, // khởi tạo trong annotations/ink-images.js
  canvasAnnotations: undefined, // khởi tạo trong annotations/ink-images.js
  compareList: undefined, // khởi tạo trong tools/compare.js
  comparePickBuf: undefined, // khởi tạo trong tools/compare.js
  frameInterval: undefined, // khởi tạo trong render/camera-scheduler.js
  ghostPreviewMode: undefined, // khởi tạo trong render/renderer.js
  gspEditorState: undefined, // khởi tạo trong annotations/ink-images.js
  mobileLoupeEnabled: undefined, // khởi tạo trong render/overlays.js
  naturalTypeEnabled: undefined, // khởi tạo trong studio/latex-studio.js
  renderFrameBudget: undefined, // khởi tạo trong render/renderer.js
  targetFps: undefined, // khởi tạo trong render/camera-scheduler.js
};
