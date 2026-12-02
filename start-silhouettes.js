(() => {
  "use strict";

  const startScreen = document.getElementById("startScreen");
  const portraits = [...startScreen.querySelectorAll(".start-silhouette")];
  const imagePaths = Array.from({ length: 10 }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return `images/SilhouettesRight/silhouette_jp_right_${number}.png`;
  });
  const interval = 4000;

  let visibleLayer = 0;
  let currentImage = -1;
  let timer;
  let running = false;
  let run = 0;

  async function showNext(activeRun) {
    const candidates = imagePaths.filter((_, index) => index !== currentImage);
    const path = candidates[Math.floor(Math.random() * candidates.length)];
    const nextLayer = currentImage === -1 ? visibleLayer : 1 - visibleLayer;
    const nextPortrait = portraits[nextLayer];

    nextPortrait.src = path;
    try {
      await nextPortrait.decode();
      if (activeRun !== run) return;
      portraits[visibleLayer].classList.remove("is-visible");
      nextPortrait.classList.add("is-visible");
      visibleLayer = nextLayer;
      currentImage = imagePaths.indexOf(path);
    } catch {
      // If a file fails to load, keep showing the current portrait.
    }
    if (activeRun === run) {
      timer = setTimeout(() => showNext(activeRun), interval);
    }
  }

  function updatePlayback() {
    const shouldRun = !startScreen.hidden && !document.hidden;
    if (shouldRun === running) return;

    running = shouldRun;
    run += 1;
    clearTimeout(timer);
    if (running) {
      const activeRun = run;
      if (currentImage === -1) {
        showNext(activeRun);
      } else {
        timer = setTimeout(() => showNext(activeRun), interval);
      }
    }
  }

  new MutationObserver(updatePlayback).observe(startScreen, {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  document.addEventListener("visibilitychange", updatePlayback);
  updatePlayback();
})();
