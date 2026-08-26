(function () {
  'use strict';

  var audio = document.getElementById('record-audio');
  var player = document.getElementById('record-player');
  var wrapper = document.getElementById('recordWrapper');
  var record = document.getElementById('record');
  var discBtn = document.getElementById('record-play-toggle');
  var barBtn = document.getElementById('record-bar-toggle');
  if (!audio || !player || !wrapper || !record) return;

  // 逐帧驱动旋转：角度持久保存在内存，暂停时锁定当前角度，不复位、不跳转
  var rotation = 0;
  var animId = null;
  var lastTimestamp = 0;
  var SPEED = 180; // 度/秒

  function rotateLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    var delta = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;
    rotation += delta * SPEED;
    record.style.transform = 'rotate(' + rotation + 'deg)';
    animId = requestAnimationFrame(rotateLoop);
  }

  function startSpin() {
    if (animId) return;
    lastTimestamp = 0;
    animId = requestAnimationFrame(rotateLoop);
  }

  function stopSpin() {
    if (animId) { cancelAnimationFrame(animId); animId = null; }
    lastTimestamp = 0;
  }

  function setPlaying(playing) {
    if (playing) {
      player.classList.add('is-playing');
      wrapper.classList.add('playing');
      startSpin();
    } else {
      player.classList.remove('is-playing');
      wrapper.classList.remove('playing');
      stopSpin();
    }
  }

  function toggle() {
    if (audio.paused) {
      var p = audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
    } else {
      audio.pause();
    }
  }

  if (discBtn) discBtn.addEventListener('click', toggle);
  if (barBtn) barBtn.addEventListener('click', toggle);

  audio.addEventListener('play', function () { setPlaying(true); });
  audio.addEventListener('pause', function () { setPlaying(false); });
  audio.addEventListener('ended', function () { setPlaying(false); });
})();
