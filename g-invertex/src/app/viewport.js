// Khi nào dùng giao diện điện thoại. Điều kiện này phải trùng với khối "ĐIỆN THOẠI" trong styles.css:
// màn hình hẹp, hoặc điện thoại xoay ngang (thấp và dùng cảm ứng).
export const PHONE_QUERY = '(max-width: 780px), (max-height: 500px) and (pointer: coarse)';

export function isPhone() {
  return window.matchMedia(PHONE_QUERY).matches;
}
