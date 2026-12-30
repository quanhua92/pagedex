// Runs inside the hidden CSP-restricted iframe created by `drawDiagram.js`, never in the main app page.
import mermaid from 'mermaid';

window.drawDiagram = async (id, source, settings) => {
  mermaid.initialize(structuredClone(settings));
  try {
    const { svg } = await mermaid.render(id, source);
    return svg;
  } finally {
    // A failed render can leave stray SVG elements behind in the frame's body.
    document.body.replaceChildren();
  }
};
