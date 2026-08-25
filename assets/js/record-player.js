(function () {
  'use strict';

  var audio = document.getElementById('record-audio');
  var player = document.getElementById('record-player');
  var toggle = document.getElementById('record-play-toggle');
  if (!audio || !player || !toggle) return;

  var KEY = 'recordPlayerState';

  function setPlaying(playing) {
    if (playing) player.classList.add('is-playing');
    else player.classList.remove('is-playing');
  }

  function saveState() {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({
        t: audio.currentTime || 0,
        playing: !audio.paused
      }));
    } catch (e) { /* ignore */ }
  }

  function readState() {
    try { return JSON.parse(sessionStorage.getItem(KEY)); }
    catch (e) { return null; }
  }

  toggle.addEventListener('click', function () {
    if (audio.paused) {
      var p = audio.play();
      if (p && p.catch) p.catch(function () { /* autoplay blocked */ });
    } else {
      audio.pause();
    }
  });

  audio.addEventListener('play', function () { setPlaying(true); saveState(); });
  audio.addEventListener('pause', function () { setPlaying(false); saveState(); });
  audio.addEventListener('ended', function () { setPlaying(false); saveState(); });

  function tryResume() {
    var st = readState();
    if (!st) { setPlaying(false); return; }
    if (typeof st.t === 'number' && st.t > 0 && st.t < (audio.duration || Infinity)) {
      try { audio.currentTime = st.t; } catch (e) { /* ignore */ }
    }
    if (st.playing) {
      var p = audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
    } else {
      setPlaying(false);
    }
  }

  // preload="none"，所以元数据加载后才尝试续播/跳进度
  if (audio.readyState >= 1) {
    tryResume();
  } else {
    audio.addEventListener('loadedmetadata', tryResume, { once: true });
  }
  // 若一直没触发 loadedmetadata（用户没点播放），保持暂停态
  setTimeout(function () {
    if (!audio.paused === false && !audio.currentTime) setPlaying(false);
  }, 1500);
})();
