(function () {
  'use strict';

  var audio = document.getElementById('record-audio');
  var player = document.getElementById('record-player');
  var wrapper = document.getElementById('recordWrapper');
  var record = document.getElementById('record');
  var discBtn = document.getElementById('record-play-toggle');
  var barBtn = document.getElementById('record-bar-toggle');
  if (!audio || !player || !wrapper || !record) return;

  function setPlaying(playing) {
    if (playing) {
      player.classList.add('is-playing');
      wrapper.classList.add('playing');
      record.classList.add('spinning');
    } else {
      player.classList.remove('is-playing');
      wrapper.classList.remove('playing');
      record.classList.remove('spinning');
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
