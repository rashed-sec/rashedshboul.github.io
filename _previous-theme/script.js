const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");

navToggle?.addEventListener("click", () => {
  const isOpen = navLinks.classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

navLinks?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    navLinks.classList.remove("open");
    navToggle?.setAttribute("aria-expanded", "false");
  });
});

document.getElementById("year").textContent = new Date().getFullYear();

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

document.querySelectorAll(".section, .expertise-card, .project-card, .timeline-item, .article-row").forEach((element) => {
  element.classList.add("reveal");
});

if (!reduceMotion && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));
} else {
  document.querySelectorAll(".reveal").forEach((element) => element.classList.add("visible"));
}

const heroVisual = document.querySelector(".hero-visual");
window.addEventListener("pointermove", (event) => {
  document.documentElement.style.setProperty("--mouse-x", `${event.clientX}px`);
  document.documentElement.style.setProperty("--mouse-y", `${event.clientY}px`);

  if (heroVisual && window.innerWidth > 900) {
    const x = (event.clientX / window.innerWidth - 0.5) * 8;
    const y = (event.clientY / window.innerHeight - 0.5) * 6;
    heroVisual.style.setProperty("--tilt-y", `${-4 + x}deg`);
    heroVisual.style.setProperty("--tilt-x", `${2 - y}deg`);
  }
});

if (!reduceMotion && window.matchMedia("(pointer: fine)").matches) {
  document.querySelectorAll(".nav-cta, .button, .text-link").forEach((glassControl) => {
    glassControl.addEventListener("pointermove", (event) => {
      const bounds = glassControl.getBoundingClientRect();
      glassControl.style.setProperty("--glass-x", `${event.clientX - bounds.left}px`);
      glassControl.style.setProperty("--glass-y", `${event.clientY - bounds.top}px`);
    });

    glassControl.addEventListener("pointerleave", () => {
      glassControl.style.setProperty("--glass-x", "50%");
      glassControl.style.setProperty("--glass-y", "50%");
    });
  });
}

const canvas = document.getElementById("liquid-canvas");

if (canvas && !reduceMotion) {
  const context = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let frame = 0;

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  const draw = () => {
    frame += 0.006;
    context.clearRect(0, 0, width, height);

    const gradient = context.createRadialGradient(
      width * (0.68 + Math.sin(frame) * 0.08),
      height * (0.28 + Math.cos(frame * 0.8) * 0.06),
      20,
      width * 0.68,
      height * 0.28,
      Math.min(width, height) * 0.48
    );
    gradient.addColorStop(0, "rgba(112, 194, 181, 0.11)");
    gradient.addColorStop(0.45, "rgba(76, 121, 139, 0.045)");
    gradient.addColorStop(1, "rgba(9, 16, 24, 0)");

    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    const second = context.createRadialGradient(
      width * (0.18 + Math.cos(frame * 0.7) * 0.05),
      height * (0.72 + Math.sin(frame) * 0.05),
      10,
      width * 0.18,
      height * 0.72,
      Math.min(width, height) * 0.38
    );
    second.addColorStop(0, "rgba(96, 145, 174, 0.08)");
    second.addColorStop(1, "rgba(9, 16, 24, 0)");
    context.fillStyle = second;
    context.fillRect(0, 0, width, height);

    requestAnimationFrame(draw);
  };

  resize();
  window.addEventListener("resize", resize);
  draw();
}
