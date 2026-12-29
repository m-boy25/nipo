// docs/dev-inspector.js — Cauldron Dynamic Inspector & Media Controls
function updateIconPreview(src) {
  const img = document.getElementById("ideIconPreview");
  if (img) img.src = src || "nipo_light.png";
}

function syncIdeThumbUI(thumbUrl) {
  const img = document.getElementById("ideThumbPreview");
  const emptyBox = document.getElementById("ideThumbEmptyBox");
  const delBtn = document.getElementById("ideDeleteThumbBtn");
  if (!img || !emptyBox || !delBtn) return;

  if (thumbUrl) {
    img.src = thumbUrl;
    img.style.display = "block";
    emptyBox.style.display = "none";
    delBtn.style.display = "inline-flex";
  } else {
    img.src = "";
    img.style.display = "none";
    emptyBox.style.display = "flex";
    delBtn.style.display = "none";
  }
}

function getDynamicHost() {
  const propsBody = document.querySelector("#panel-props .cauldron-panel-body");
  if (!propsBody) return null;
  let host = document.getElementById("dynamicPropsHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "dynamicPropsHost";
    host.style.marginTop = "8px";
    host.style.paddingTop = "12px";
    host.style.borderTop = "1px solid var(--border-dim)";
    propsBody.appendChild(host);
  }
  return host;
}

function appendControlRow(host, labelText, val, onChange) {
  const row = document.createElement("div");
  row.className = "field";

  if (typeof val === "number") {
    const isFloat = !Number.isInteger(val) || (val >= 0 && val <= 2);
    const min = val < 0 ? val * 2 : 0;
    const max = isFloat ? Math.max(2, val * 2) : Math.max(100, val * 2);
    const step = isFloat ? 0.05 : 1;

    const head = document.createElement("div");
    head.style.cssText = "display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;";
    const lbl = document.createElement("label");
    lbl.style.margin = "0";
    lbl.textContent = labelText;
    const badge = document.createElement("span");
    badge.style.cssText = "font-size:0.75rem; color:var(--accent); font-weight:700;";
    badge.textContent = String(val);
    head.append(lbl, badge);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(val);
    slider.style.cssText = "width:100%; accent-color:var(--accent);";
    slider.addEventListener("input", () => {
      const next = parseFloat(slider.value);
      badge.textContent = String(next);
      onChange(next);
    });
    row.append(head, slider);
  } else if (typeof val === "boolean") {
    row.style.cssText = "display:flex; align-items:center; justify-content:space-between;";
    const lbl = document.createElement("label");
    lbl.style.cssText = "margin:0; color:var(--text-main);";
    lbl.textContent = labelText;
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = val;
    chk.style.cssText = "width:16px; height:16px; accent-color:var(--accent);";
    chk.addEventListener("change", () => onChange(chk.checked));
    row.append(lbl, chk);
  } else {
    const lbl = document.createElement("label");
    lbl.textContent = labelText;
    const inp = document.createElement("input");
    inp.className = "input";
    inp.type = "text";
    inp.value = String(val ?? "");
    inp.addEventListener("input", () => onChange(inp.value));
    row.append(lbl, inp);
  }

  host.appendChild(row);
}

function renderDynamicProperties() {
  const host = getDynamicHost();
  if (!host) return;
  host.innerHTML = "";

  const header = document.createElement("div");
  header.className = "pane-label";
  header.style.marginBottom = "10px";
  header.textContent = "Detected Variables & Assets";
  host.appendChild(header);

  let foundCount = 0;

  function inspectConfigTree(obj, pathArr) {
    if (!obj || typeof obj !== "object") return;
    Object.entries(obj).forEach(([key, val]) => {
      if (key === "example_prompts") return;
      const nextPath = [...pathArr, key];
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        inspectConfigTree(val, nextPath);
      } else if (!Array.isArray(val)) {
        foundCount++;
        appendControlRow(host, nextPath.join(" › "), val, (newVal) => {
          try {
            const latest = JSON.parse(files["manifest.json"]);
            let cursor = latest.config;
            for (let i = 0; i < nextPath.length - 1; i++) cursor = cursor[nextPath[i]];
            cursor[nextPath[nextPath.length - 1]] = newVal;
            files["manifest.json"] = JSON.stringify(latest, null, 2);
            if (activeFile === "manifest.json") {
              document.getElementById("codeEditor").value = files["manifest.json"];
            }
          } catch (e) {}
        });
      }
    });
  }

  try {
    const manifestObj = JSON.parse(files["manifest.json"] || "{}");
    inspectConfigTree(manifestObj.config, []);
  } catch (e) {}

  ["plugin.luau", "helper.py"].forEach(fname => {
    const lines = (files[fname] || "").split("\n");
    lines.forEach((line, idx) => {
      const m = line.match(/^\s*(?:local\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/);
      if (!m) return;
      const varName = m[1];
      const rawExpr = m[2].replace(/--.*$/, "").replace(/#.*$/, "").trim();

      let parsedVal = null;
      if (/^-?\d+(\.\d+)?$/.test(rawExpr)) parsedVal = parseFloat(rawExpr);
      else if (rawExpr === "true" || rawExpr === "True") parsedVal = true;
      else if (rawExpr === "false" || rawExpr === "False") parsedVal = false;
      else if ((rawExpr.startsWith('"') && rawExpr.endsWith('"')) || (rawExpr.startsWith("'") && rawExpr.endsWith("'"))) {
        parsedVal = rawExpr.slice(1, -1);
      } else return;

      foundCount++;
      appendControlRow(host, `${varName} (${fname})`, parsedVal, (newVal) => {
        const updatedLines = (files[fname] || "").split("\n");
        if (!updatedLines[idx]) return;
        let formatted = String(newVal);
        if (typeof newVal === "boolean") {
          formatted = fname.endsWith(".py") ? (newVal ? "True" : "False") : (newVal ? "true" : "false");
        } else if (typeof newVal === "string") {
          formatted = JSON.stringify(newVal);
        }
        updatedLines[idx] = updatedLines[idx].replace(/=\s*.+$/, "= " + formatted);
        files[fname] = updatedLines.join("\n");
        if (activeFile === fname) {
          document.getElementById("codeEditor").value = files[fname];
        }
      });
    });
  });

  if (foundCount === 0) {
    const empty = document.createElement("p");
    empty.style.cssText = "font-size:0.75rem; color:var(--text-dim);";
    empty.textContent = "Add variables in code (e.g. local SPEED = 16) or config keys in manifest.json to auto-generate sliders and inputs here.";
    host.appendChild(empty);
  }
}
