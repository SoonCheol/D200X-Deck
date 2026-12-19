'use strict';
// Display policy values are expressed in seconds.

const DISPLAY_IDLE = [0, 60, 300, 600, 1800, 3600];
const DISPLAY_DETACH = [0, 1, 30, 60, 300, 600];

function validateDisplayPolicy(value) {
  if (!DISPLAY_IDLE.includes(value?.idleSeconds) || !DISPLAY_DETACH.includes(value?.detachSeconds)) {
    throw Error('화면 절전 설정 오류');
  }
  return {idleSeconds: value.idleSeconds, detachSeconds: value.detachSeconds};
}

module.exports = {validateDisplayPolicy};

