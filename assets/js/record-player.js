(function () {
  'use strict';

  var audio = document.getElementById('record-audio');
  var player = document.getElementById('record-player');
  var toggle = document.getElementById('record-play-toggle');
  if (!audio || !player || !toggle) return;

  function setPlaying(playing) {
    if (playing) player.classList.add('is-playing');
    else player.classList.remove('is-playing');
  }

  toggle.addEventListener('click', function () {
    if (audio.paused) {
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      audio.pause();
    }
  });

  audio.addEventListener('play', function () { setPlaying(true); });
  audio.addEventListener('pause', function () { setPlaying(false); });
  audio.addEventListener('ended', function () { setPlaying(false); });
})();
