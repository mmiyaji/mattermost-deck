import { contrastRatio } from "./mattermostTheme";

type RGB = [number, number, number];
const css = (color: RGB) => `rgb(${color.join(", ")})`;
function mix(front: RGB, back: RGB, alpha: number): RGB {
  return front.map((value, index) => Math.round(value * alpha + back[index] * (1 - alpha))) as RGB;
}

export function chooseHealthyIconColor(background: RGB, hoverBackground: RGB, text: RGB, success: RGB): string {
  const score = (color: RGB) => Math.min(
    contrastRatio(css(color), css(background)),
    contrastRatio(css(color), css(hoverBackground)),
  );
  const tinted = mix(success, text, 0.55);
  if (score(tinted) >= 3) return css(tinted);
  if (score(text) >= 3) return css(text);
  const black: RGB = [0, 0, 0];
  const white: RGB = [255, 255, 255];
  return css(score(black) >= score(white) ? black : white);
}

export function readHealthyIconColor(button: HTMLButtonElement): string | undefined {
  const topbar = button.closest(".deck-topbar");
  const shell = topbar?.closest(".deck-shell");
  const ctx = button.ownerDocument.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!topbar || !shell || !ctx) return;
  const buttonStyle = getComputedStyle(button);
  const text = buttonStyle.color;
  const success = buttonStyle.getPropertyValue("--deck-success").trim();
  const hoverStrength = Number.parseFloat(buttonStyle.getPropertyValue("--deck-status-hover-strength")) / 100;
  if (!CSS.supports("color", text) || !CSS.supports("color", success) || !Number.isFinite(hoverStrength)) return;

  const paint = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  };
  const sample = (): RGB => {
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  };
  paint(getComputedStyle(shell).backgroundColor);
  paint(getComputedStyle(topbar).backgroundColor);
  const background = sample();
  // Match the CSS hover overlay, including translucency in a custom theme's text.
  ctx.globalAlpha = hoverStrength;
  paint(text);
  const hoverBackground = sample();
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, 1, 1);
  paint(css(background));
  paint(text);
  const foreground = sample();
  paint(css(background));
  paint(success);
  return chooseHealthyIconColor(background, hoverBackground, foreground, sample());
}
