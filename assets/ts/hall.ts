type HallRoom = {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  description: string;
  accent: string;
  palette: string;
  article: string;
  demo?: string;
};

const initHall = () => {
  const shell = document.querySelector<HTMLElement>("[data-hall]");
  if (!shell) return;

  const panels = [...document.querySelectorAll<HTMLElement>("[data-hall-room-panel]")];
  const rooms: HallRoom[] = panels.map((panel, index) => {
    const firstExhibit = panel.querySelector<HTMLButtonElement>("[data-hall-exhibit]");
    return {
      id: panel.dataset.hallRoomPanel || "",
      number: panel.querySelector(".hall-room__intro > span")?.textContent?.trim() || String(index + 1).padStart(2, "0"),
      title: panel.querySelector("h3")?.textContent?.trim() || "",
      subtitle: panel.querySelector(".hall-room__intro p")?.textContent?.trim() || "",
      description: panel.dataset.description || "",
      accent: panel.dataset.accent || "#8fb7ff",
      palette: panel.dataset.palette || "#07142c, #1c4678",
      article: firstExhibit?.dataset.article || "",
      demo: firstExhibit?.dataset.demo || "",
    };
  });
  if (!rooms.length) return;

  const title = shell.querySelector<HTMLElement>("[data-hall-title]");
  const kicker = shell.querySelector<HTMLElement>("[data-hall-kicker]");
  const number = shell.querySelector<HTMLElement>("[data-hall-number]");
  const description = shell.querySelector<HTMLElement>("[data-hall-description]");
  const label = shell.querySelector<HTMLElement>("[data-hall-label]");
  const hero = shell.querySelector<HTMLImageElement>("[data-hall-hero]");
  const article = shell.querySelector<HTMLAnchorElement>("[data-hall-article]");
  const artifact = shell.querySelector<HTMLElement>("[data-hall-artifact]");
  const dots = [...shell.querySelectorAll<HTMLButtonElement>("[data-hall-room]")];
  const initialHash = location.hash.slice(1);
  let index = Math.max(0, rooms.findIndex((room) => room.id === (initialHash || shell.dataset.room)));

  const applyRoom = (next: number, updateHash = true) => {
    index = (next + rooms.length) % rooms.length;
    const room = rooms[index];
    const [backgroundA, backgroundB] = room.palette.split(",").map((value) => value.trim());
    shell.dataset.room = room.id;
    shell.style.setProperty("--hall-accent", room.accent);
    shell.style.setProperty("--hall-bg-a", backgroundA || "#07142c");
    shell.style.setProperty("--hall-bg-b", backgroundB || "#1c4678");
    if (title) title.textContent = room.subtitle;
    if (kicker) kicker.textContent = room.title;
    if (number) number.textContent = room.number;
    if (description) description.textContent = room.description;
    if (label) label.textContent = `主展品 · ${room.number}`;
    if (hero) hero.alt = `${room.title}展厅主视觉`;
    if (article) article.href = room.article;
    dots.forEach((dot) => dot.setAttribute("aria-pressed", String(dot.dataset.hallRoom === room.id)));
    panels.forEach((panel) => { panel.hidden = panel.dataset.hallRoomPanel !== room.id; });

    const first = panels[index]?.querySelector<HTMLButtonElement>("[data-hall-exhibit]");
    if (hero && first?.dataset.image && first.dataset.image !== hero.src) {
      artifact?.classList.add("is-changing");
      window.setTimeout(() => {
        hero.src = first.dataset.image || "";
        artifact?.classList.remove("is-changing");
      }, 220);
    }
    if (updateHash) window.history.replaceState(null, "", `#${room.id}`);
  };

  shell.querySelector("[data-hall-prev]")?.addEventListener("click", () => applyRoom(index - 1));
  shell.querySelector("[data-hall-next]")?.addEventListener("click", () => applyRoom(index + 1));
  dots.forEach((dot, roomIndex) => dot.addEventListener("click", () => applyRoom(roomIndex)));
  shell.querySelector("[data-hall-explore]")?.addEventListener("click", () => {
    shell.querySelector(".hall-exhibits")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  window.addEventListener("hashchange", () => {
    const nextIndex = rooms.findIndex((room) => room.id === location.hash.slice(1));
    if (nextIndex >= 0) applyRoom(nextIndex, false);
  });
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || (event.target instanceof HTMLElement && event.target.isContentEditable)) return;
    if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") applyRoom(index - 1);
    if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") applyRoom(index + 1);
  });

  const dialog = shell.querySelector<HTMLDialogElement>("[data-hall-dialog]");
  const visual = dialog?.querySelector<HTMLElement>("[data-hall-detail-visual]");
  const detailTitle = dialog?.querySelector<HTMLElement>("[data-hall-detail-title]");
  const detailCaption = dialog?.querySelector<HTMLElement>("[data-hall-detail-caption]");
  const detailArticle = dialog?.querySelector<HTMLAnchorElement>("[data-hall-detail-article]");
  const detailDemo = dialog?.querySelector<HTMLAnchorElement>("[data-hall-detail-demo]");

  shell.querySelectorAll<HTMLButtonElement>("[data-hall-exhibit]").forEach((button) => button.addEventListener("click", () => {
    if (!dialog || !visual) return;
    const exhibitTitle = button.dataset.title || "展品";
    if (detailTitle) detailTitle.textContent = exhibitTitle;
    if (detailCaption) detailCaption.textContent = button.dataset.caption || "";
    if (detailArticle) detailArticle.href = button.dataset.article || "#";
    if (detailDemo) {
      detailDemo.hidden = !button.dataset.demo;
      if (button.dataset.demo) detailDemo.href = button.dataset.demo;
    }

    visual.replaceChildren();
    if (button.dataset.model) {
      const viewer = document.createElement("model-viewer");
      viewer.setAttribute("src", button.dataset.model);
      viewer.setAttribute("camera-controls", "");
      viewer.setAttribute("auto-rotate", "");
      viewer.setAttribute("shadow-intensity", "1");
      viewer.setAttribute("exposure", "1");
      viewer.setAttribute("alt", exhibitTitle);
      visual.append(viewer);
    } else if (button.dataset.image) {
      const image = document.createElement("img");
      image.src = button.dataset.image;
      image.alt = exhibitTitle;
      image.decoding = "async";
      visual.append(image);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "hall-exhibit__placeholder";
      placeholder.textContent = button.dataset.kind === "demo" ? "LIVE DEMO" : "ARTICLE";
      visual.append(placeholder);
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }));

  shell.querySelector("[data-hall-close]")?.addEventListener("click", () => dialog?.close());
  dialog?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) dialog.close();
  });
  dialog?.addEventListener("close", () => visual?.replaceChildren());
  applyRoom(index, false);
};

export { initHall };
