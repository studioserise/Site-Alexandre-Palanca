/* Galerie défilante : défilement lent en boucle, arrêt au survol, diaporama dans la case survolée,
   défilement à la main par clic glissé, clic sur une case = même série dans le portfolio. */
(function () {
  'use strict';

  var SPEED = 52;        // pixels par seconde
  var HOVER_SPEED = 0.2; // au survol, la galerie ralentit à 20 % de sa vitesse (sans s'arrêter)
  var EASE = 2.5;        // rapidité du ralentissement / de la reprise
  var SLIDE_DELAY = 1200; // temps entre deux images dans une case survolée (avant : 1600)
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Certains navigateurs (dont l'aperçu de VS Code) ne lisent pas le .mp4 : on prend alors la version .webm.
  function playableSource(video, src) {
    if (/\.mp4$/i.test(src) && !video.canPlayType('video/mp4; codecs="avc1.64001F"')) return src.replace(/\.mp4$/i, '.webm');
    return src;
  }

  function setupTile(tile) {
    var images = tile.querySelectorAll('img');
    var index = 0;
    var timer = null;
    // Les images 2 et 3 d'une case ne sont téléchargées qu'au premier survol (data-src) :
    // la page s'ouvre beaucoup plus vite.
    function loadAll() {
      Array.prototype.forEach.call(images, function (img) {
        var src = img.getAttribute('data-src');
        var srcset = img.getAttribute('data-srcset');
        if (srcset) { img.srcset = srcset; img.removeAttribute('data-srcset'); }
        if (src) { img.src = src; img.removeAttribute('data-src'); }
      });
    }
    var videoSrc = tile.getAttribute('data-video');
    var video = null;
    if (images[0]) images[0].classList.add('is-active');

    // Case vidéo : une image au repos, la vidéo se lance au survol (créée seulement à ce moment-là).
    if (videoSrc) {
      return {
        start: function () {
          tile.classList.add('is-hovered');
          if (!video) {
            video = document.createElement('video');
            video.muted = true;
            video.loop = true;
            video.playsInline = true;
            video.preload = 'auto';
            video.setAttribute('aria-hidden', 'true');
            video.poster = images[0] ? images[0].src : '';
            video.src = playableSource(video, videoSrc);
            tile.appendChild(video);
          }
          video.currentTime = 0;
          var playing = video.play();
          if (playing) playing.catch(function () {});
          tile.classList.add('is-playing');
        },
        stop: function () {
          tile.classList.remove('is-hovered', 'is-playing');
          if (video) video.pause();
        },
        // Écran tactile : la case au centre passe en couleur, sans lancer la vidéo (pas de téléchargement imposé).
        focus: function () { tile.classList.add('is-hovered'); },
        blur: function () { tile.classList.remove('is-hovered'); }
      };
    }

    function show(next) {
      images[index].classList.remove('is-active');
      index = next % images.length;
      images[index].classList.add('is-active');
    }

    return {
      start: function () {
        tile.classList.add('is-hovered');
        loadAll();
        if (images.length < 2 || timer) return;
        timer = setInterval(function () { show(index + 1); }, SLIDE_DELAY);
      },
      stop: function () {
        tile.classList.remove('is-hovered');
        clearInterval(timer);
        timer = null;
      }
    };
  }

  function setupReel(reel) {
    var track = reel.querySelector('.photo-reel-track');
    if (!track) return;
    var originals = Array.prototype.slice.call(track.children);
    var count = originals.length;

    // Deux copies supplémentaires pour une boucle sans trou, quelle que soit la largeur.
    for (var copy = 0; copy < 2; copy++) {
      originals.forEach(function (tile) {
        var clone = tile.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        clone.querySelectorAll('img').forEach(function (img) { img.alt = ''; });
        track.appendChild(clone);
      });
    }

    var paused = false;
    var visible = false;
    var offset = 0;
    var last = 0;
    var speedFactor = 1; // 1 = vitesse normale, glisse en douceur vers HOVER_SPEED au survol

    var tiles = Array.prototype.slice.call(track.children);
    var controls = tiles.map(function (tile) {
      var control = setupTile(tile);
      tile.addEventListener('pointerenter', function (event) {
        if (event.pointerType === 'touch') return;
        paused = true;
        control.start();
      });
      tile.addEventListener('pointerleave', function (event) {
        if (event.pointerType === 'touch') return;
        paused = false;
        control.stop();
      });
      return control;
    });

    // Écran tactile (pas de survol) : la case la plus proche du centre passe d'elle-même en couleur
    // et fait défiler ses images, comme une case survolée à la souris. La galerie continue de défiler.
    var focused = -1;
    function focusCenter() {
      if (!visible) return;
      var box = reel.getBoundingClientRect();
      var center = box.left + box.width / 2;
      var best = -1, bestDistance = Infinity;
      tiles.forEach(function (tile, i) {
        var r = tile.getBoundingClientRect();
        var distance = Math.abs(r.left + r.width / 2 - center);
        if (distance < bestDistance) { bestDistance = distance; best = i; }
      });
      if (best === focused) return;
      if (focused >= 0) (controls[focused].blur || controls[focused].stop)();
      focused = best;
      (controls[best].focus || controls[best].start)();
    }
    if (window.matchMedia('(hover: none)').matches) setInterval(focusCenter, 400);

    function loopWidth() {
      var tiles = track.children;
      return tiles[count].offsetLeft - tiles[0].offsetLeft;
    }

    // Garde le décalage dans une boucle, dans les deux sens.
    function wrap() {
      var width = loopWidth();
      if (width <= 0) return;
      offset = ((offset % width) + width) % width;
    }

    function render() {
      track.style.transform = 'translate3d(' + (-offset) + 'px,0,0)';
    }

    // Clic glissé (souris) ou glissement au doigt pour faire défiler à la main.
    var dragging = false;
    var dragStartX = 0;
    var dragStartOffset = 0;
    var dragMoved = false;
    var pressedTile = null;

    reel.addEventListener('dragstart', function (event) { event.preventDefault(); });

    reel.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging = true;
      dragMoved = false;
      pressedTile = event.target.closest('.photo-reel-tile');
      dragStartX = event.clientX;
      dragStartOffset = offset;
      reel.classList.add('is-dragging');
      reel.setPointerCapture(event.pointerId);
    });

    reel.addEventListener('pointermove', function (event) {
      if (!dragging) return;
      if (Math.abs(event.clientX - dragStartX) > 6) dragMoved = true;
      offset = dragStartOffset - (event.clientX - dragStartX);
      wrap();
      render();
    });

    function endDrag(event) {
      if (!dragging) return;
      dragging = false;
      reel.classList.remove('is-dragging');
      if (reel.hasPointerCapture(event.pointerId)) reel.releasePointerCapture(event.pointerId);
    }
    // Un simple clic (sans glisser) sur une case : on descend au portfolio sur la même série.
    reel.addEventListener('pointerup', function (event) {
      var clicked = dragging && !dragMoved && pressedTile;
      endDrag(event);
      if (clicked) openPortfolio(pressedTile);
    });
    reel.addEventListener('pointercancel', endDrag);

    function frame(time) {
      if (!visible) { last = 0; return; }
      if (last && !dragging && !reduceMotion) {
        var dt = Math.min(time - last, 100) / 1000;
        var wanted = paused ? HOVER_SPEED : 1;
        speedFactor += (wanted - speedFactor) * Math.min(1, dt * EASE);
        offset += SPEED * speedFactor * dt;
        wrap();
        render();
      }
      last = time;
      requestAnimationFrame(frame);
    }

    // Le défilement ne tourne que lorsque la galerie est à l'écran.
    new IntersectionObserver(function (entries) {
      var wasVisible = visible;
      visible = entries[0].isIntersecting;
      if (visible && !wasVisible) requestAnimationFrame(frame);
    }).observe(reel);
  }

  function openPortfolio(tile) {
    var id = tile.getAttribute('data-portfolio');
    var target = document.getElementById('portfolio');
    if (!id || !target) return;
    document.dispatchEvent(new CustomEvent('portfolio:show', { detail: { id: id, set: Number(tile.getAttribute('data-set')) || 0 } }));
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }

  function init() {
    document.querySelectorAll('[data-photo-reel]').forEach(setupReel);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
