import "./style.css";

const root = document.querySelector<HTMLDivElement>("#app");

if (!root) {
  throw new Error("Missing #app root element");
}

const mount = root;

async function boot(): Promise<void> {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/shadow") {
    const { ShadowMathApp } = await import("./shadow");
    const app = new ShadowMathApp(mount);
    await app.init();
    return;
  }
  if (path === "/zero") {
    const { ZeroApp } = await import("./zero");
    const app = new ZeroApp(mount);
    await app.init();
    return;
  }
  const { TheGameApp } = await import("./app");
  const app = new TheGameApp(mount);
  await app.init();
}

void boot();
