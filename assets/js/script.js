// MakeNear AI – shared script (Homepage part)
// Featured businesses are loaded from active MySQL business accounts through Flask.
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

async function renderFeaturedBusinesses() {
  const box = document.getElementById("featuredBusinesses");
  if (!box) return;

  box.innerHTML = '<div class="col-12"><p class="mn-home-loading">Loading local businesses...</p></div>';
  try {
    const response = await fetch("/api/public/businesses", { headers: { "Accept": "application/json" } });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || "Could not load businesses.");

    const businesses = Array.isArray(result.businesses) ? result.businesses : [];
    if (!businesses.length) {
      box.innerHTML = '<div class="col-12"><div class="mn-home-empty"><i class="bi bi-shop"></i><p>No registered businesses are available yet.</p><span>Registered businesses will appear here automatically.</span></div></div>';
      return;
    }

    box.innerHTML = businesses.map(b => {
      const category = String(b.category || "");
      const icon = category === "Tailoring" ? "bi-scissors" : "bi-hammer";
      const skills = Array.isArray(b.skills) ? b.skills : [];
      const skillTags = skills.slice(0, 3).map(skill => `<span class="mn-tag">${escapeHTML(skill)}</span>`).join("");
      const location = [b.city, b.district].filter(Boolean).map(escapeHTML).join(", ");
      return `
        <div class="col-md-6 col-lg-4">
          <article class="mn-featured-card">
            <div class="mn-featured-photo ${category === "Tailoring" ? "mn-biz-tailor" : "mn-biz-wood"}">
              ${b.profile_image
  ? `<img src="${escapeHTML(b.profile_image)}" alt="${escapeHTML(b.business_name)}">`
  : `<i class="bi ${icon}" aria-hidden="true"></i>`}
            </div>
            <div class="mn-featured-body">
              <span class="mn-business-category">${escapeHTML(category)}</span>
              <h3>${escapeHTML(b.business_name)}</h3>
              <p class="mn-business-location"><i class="bi bi-geo-alt-fill"></i> ${location || "Location not provided"}</p>
              ${skillTags ? `<div class="mn-business-skills">${skillTags}</div>` : ""}
              <a href="pages/login.html" class="btn mn-business-profile">View Profile</a>
            </div>
          </article>
        </div>`;
    }).join("");
  } catch (error) {
    console.error("Featured businesses error:", error);
    box.innerHTML = '<div class="col-12"><div class="mn-home-empty"><i class="bi bi-wifi-off"></i><p>Businesses could not be loaded.</p><span>Please make sure Flask and MySQL are running, then refresh this page.</span></div></div>';
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderFeaturedBusinesses();
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
});

/* ===== Authentication forms (demonstration only, no backend) ===== */

// Show / hide password
document.addEventListener("click", e => {
  const btn = e.target.closest(".toggle-pw");
  if (!btn) return;
  const input = document.querySelector(btn.dataset.target);
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.innerHTML = show ? '<i class="bi bi-eye-slash"></i>' : '<i class="bi bi-eye"></i>';
});

// Returns an error message, or "" if the field is valid
function fieldError(input) {
  const v = input.value.trim();
  const label = input.dataset.label || "This field";
  if (input.required && v === "") return label + " is required.";
  if (input.type === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Enter a valid email address.";
  if (input.dataset.phone !== undefined && v && !/^\+?[0-9\s-]{9,15}$/.test(v)) return "Enter a valid phone number (9-15 digits).";
  if (input.dataset.min && v.length < Number(input.dataset.min)) return label + " must be at least " + input.dataset.min + " characters.";
  if (input.dataset.match && v !== document.querySelector(input.dataset.match).value) return "Passwords do not match.";
  return "";
}

function showFieldError(input) {
  const msg = fieldError(input);
  input.classList.toggle("is-invalid", msg !== "");
  const fb = input.closest(".mb-3").querySelector(".invalid-feedback");
  if (fb) { fb.textContent = msg; fb.style.display = msg ? "block" : "none"; }
  return msg === "";
}

// DEMONSTRATION ONLY: the "Login as" choice decides which dashboard opens.
// With the real backend, Flask must check the role stored in MySQL for that account.
function nextPage(form) {
  if (form.dataset.auth === "login") {
    const role = form.querySelector('input[name="role"]:checked').value;
    return { customer: "customer-dashboard.html", business: "business-dashboard.html" }[role];
  }
  return form.dataset.next;
}

// Form field ids on the page -> names the Flask API expects
const apiFieldNames = { fullName: "full_name", ownerName: "owner_name", businessName: "business_name", confirm: "confirm_password" };
const SERVER_HELP = "Cannot reach the server. Start Flask (python app.py) and open the site from http://127.0.0.1:5000";

async function submitToServer(form) {
  const btn = form.querySelector('button[type="submit"]');
  const label = btn.textContent;
  const payload = {};
  form.querySelectorAll("input, select").forEach(f => {
    if (f.type === "radio") { if (f.checked) payload[f.name] = f.value; return; }
    if (f.type === "checkbox") return;
    payload[apiFieldNames[f.id] || f.id] = f.type === "password" ? f.value : f.value.trim();
  });
  btn.disabled = true; btn.textContent = "Please wait...";
  try {
    const res = await fetch(form.dataset.api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    let data = {};
    try { data = await res.json(); } catch (e) { /* not JSON, e.g. Live Server */ }
    if (res.ok && data.success) {
      showAlert(form, "success", data.message || "Login successful. Opening your dashboard...");
      setTimeout(() => { window.location.href = data.redirect || form.dataset.next; }, 1000);
      return;                                            // keep the button disabled while we move on
    }
    showAlert(form, "danger", data.message || SERVER_HELP);
  } catch (e) {
    showAlert(form, "danger", SERVER_HELP);
  }
  btn.disabled = false; btn.textContent = label;
}

function showAlert(form, type, text) {
  const box = form.querySelector(".form-alert");
  box.innerHTML = `<div class="alert alert-${type}" role="alert">${text}</div>`;
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("form[data-auth]").forEach(form => {
    const fields = form.querySelectorAll("input, select");
    fields.forEach(f => f.addEventListener("blur", () => showFieldError(f)));
    fields.forEach(f => f.addEventListener("input", () => { if (f.classList.contains("is-invalid")) showFieldError(f); }));

    form.addEventListener("submit", e => {
      e.preventDefault();
      let ok = true;
      fields.forEach(f => { if (!showFieldError(f)) ok = false; });
      if (!ok) { showAlert(form, "danger", "Please fix the errors below and try again."); return; }

      if (form.dataset.api) { submitToServer(form); return; }   // real Flask + MySQL

      // DEMONSTRATION ONLY (forms without data-api, e.g. forgot password): show a message and move on.
      showAlert(form, "success", form.dataset.success);
      setTimeout(() => { window.location.href = nextPage(form); }, 1500);
    });
  });
});

/* ===== Customer Dashboard (sample data, no backend) ===== */
const sampleCustomer = { name: "Sample Customer" };
const sampleStats = { requests: 3, matched: 5, quotations: 2, orders: 1 };
const sampleNotifications = [
  { icon: "bi-receipt",        text: "New quotation received from Sample Tailor Studio.", time: "2 hours ago" },
  { icon: "bi-shop",           text: "5 businesses matched your tailoring request.",       time: "Yesterday" },
  { icon: "bi-box-seam",       text: "Your order is now In Progress.",                     time: "2 days ago" }
];

async function renderCustomerDashboard() {
  const nameEl = document.getElementById("customerName");
  if (!nameEl) return;                       // not on the dashboard page
  nameEl.textContent = getCustomerProfile().fullName;

  let stats = null, notes = null;
  try {                                      // real data from Flask + MySQL
    const res = await fetch("/api/customer/dashboard");
    if (res.ok) {
      const json = await res.json();
      stats = json.stats;
      notes = json.notifications.map(n => ({ icon: "bi-bell", text: n.message, time: fmtDate(n.created_at) }));
    }
  } catch (e) { /* no server: demonstration data */ }
  if (!stats) {
    stats = { requests: getMyRequests().length, matched: sampleStats.matched, quotations: sampleStats.quotations, orders: sampleStats.orders };
    notes = sampleNotifications;
  }
  document.getElementById("statRequests").textContent   = stats.requests;
  document.getElementById("statMatched").textContent    = stats.matched;
  document.getElementById("statQuotations").textContent = stats.quotations;
  document.getElementById("statOrders").textContent     = stats.orders;

  const list = document.getElementById("notificationList");
  if (notes.length === 0) {                  // empty state
    list.innerHTML = '<p class="text-secondary-mn mb-0">No notifications yet.</p>';
    return;
  }
  list.innerHTML = notes.map(n => `
    <div class="mn-notice"><i class="bi ${n.icon}"></i>
      <div><div>${n.text}</div><small class="text-secondary-mn">${n.time}</small></div></div>`).join("");
}

// Logout asks for confirmation (demonstration: just goes to the login page)
document.addEventListener("click", e => {
  const link = e.target.closest(".logout-link");
  if (!link) return;
  e.preventDefault();
  if (!confirm("Are you sure you want to log out?")) return;
  fetch("/api/logout", { method: "POST" }).catch(() => {}).finally(() => { window.location.href = link.href; });
});

document.addEventListener("DOMContentLoaded", renderCustomerDashboard);

/* ===== Page 04: AI Custom Request =====
   DEMONSTRATION ONLY: extractRequirements() below is a SIMULATED AI.
   Later, replace it with a fetch() call to the Flask backend, which will call the real LLM API. */
const requirementFields = {
  Tailoring: [
    ["productType", "Product Type"], ["clothingStyle", "Clothing Style"], ["fabric", "Fabric Preference"],
    ["colour", "Colour"], ["size", "Size"], ["special", "Special Requirements"]
  ],
  Woodworking: [
    ["productType", "Product Type"], ["material", "Material Preference"], ["dimensions", "Dimensions"],
    ["finish", "Colour/Finish"], ["design", "Design Details"], ["special", "Special Requirements"]
  ]
};

function findWord(text, words) {
  const t = text.toLowerCase();
  return words.find(w => t.includes(w)) || "";
}
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";

function extractRequirements(category, text) {      // simulated AI
  const colours = ["black","white","blue","red","green","brown","grey","gray","navy","cream","natural"];
  if (category === "Tailoring") {
    const size = (text.match(/\b(xxl|xl|xs|s|m|l)\b/i) || [""])[0].toUpperCase();
    return {
      productType: cap(findWord(text, ["shirt","dress","trousers","suit","uniform","saree blouse","skirt"])),
      clothingStyle: cap(findWord(text, ["formal","casual","traditional","party","office"])),
      fabric: cap(findWord(text, ["cotton","linen","silk","polyester","denim"])),
      colour: cap(findWord(text, colours)),
      size: size, special: ""
    };
  }
  const dim = (text.match(/\d+(\.\d+)?\s?(x|×)\s?\d+(\.\d+)?(\s?(x|×)\s?\d+(\.\d+)?)?\s?(cm|mm|m|ft|inch|in)?/i) || [""])[0];
  return {
    productType: cap(findWord(text, ["table","chair","cabinet","wardrobe","bed","shelf","desk","door"])),
    material: cap(findWord(text, ["teak","mahogany","pine","plywood","oak","jak"])),
    dimensions: dim,
    finish: cap(findWord(text, colours.concat(["polished","matte","varnish"]))),
    design: "", special: ""
  };
}

function initCustomRequest() {
  const form = document.getElementById("requestForm");
  if (!form) return;
  const category = document.getElementById("category"), desc = document.getElementById("description");
  const imgInput = document.getElementById("refImage"), preview = document.getElementById("imgPreview");
  const msg = document.getElementById("requestMsg"), results = document.getElementById("resultsBox");
  const fieldsBox = document.getElementById("reqFields"), actions = document.getElementById("reqActions");
  const extractBtn = document.getElementById("extractBtn");
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const alertBox = (type, text) => msg.innerHTML = text ? `<div class="alert alert-${type}">${text}</div>` : "";
  const emptyState = () => {
    results.innerHTML = '<div class="mn-empty"><i class="bi bi-stars"></i><p class="mt-2 mb-0">Describe your product and click “Extract Requirements with AI”.</p></div>';
    fieldsBox.innerHTML = ""; actions.classList.add("d-none");
  };
  emptyState();
  imgInput.addEventListener("change", () => {
    const file = imgInput.files[0]; preview.classList.add("d-none");
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024) {
      alertBox("danger", "Please choose an image smaller than 2 MB."); imgInput.value = ""; return;
    }
    alertBox("", "");
    const reader = new FileReader();
    reader.onload = e => { preview.src = e.target.result; preview.classList.remove("d-none"); };
    reader.readAsDataURL(file);
  });
  category.addEventListener("change", emptyState);

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!category.value) { alertBox("danger", "Please select a product category."); return; }
    if (desc.value.trim().length < 15) { alertBox("danger", "Please describe your product in at least 15 characters."); return; }
    alertBox("", "");
    extractBtn.disabled = true;
    extractBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Extracting...';
    actions.classList.add("d-none"); fieldsBox.innerHTML = "";
    results.innerHTML = '<div class="mn-empty"><div class="spinner-border text-success"></div><p class="mt-3 mb-0">Extracting product requirements…</p></div>';
    let extracted = null, source = "demo";
    try {
      const res = await fetch("/api/ai/extract", {method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({category:category.value, description:desc.value.trim()})});
      const data = await res.json();
      if (res.ok && data.success) { extracted = data.requirements; source = data.source || "AI"; }
      else if (res.status !== 503 && res.status !== 404 && res.status !== 405) throw new Error(data.message || "AI extraction failed.");
    } catch (err) {
      if (err.message && err.message !== "Failed to fetch") {
        alertBox("warning", esc(err.message) + " You can still review the local demonstration extraction.");
      }
    }
    if (!extracted) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const demo = extractRequirements(category.value, desc.value);
      extracted = {};
      Object.entries(demo).forEach(([key,value]) => {
        const map = {productType:"Product Type", clothingStyle:"Clothing Style", fabric:"Fabric Preference", colour:"Colour",
          size:"Size", special:"Special Requirements", material:"Material Preference", dimensions:"Dimensions", finish:"Colour/Finish", design:"Design Details"};
        extracted[key] = value;
      });
      source = "demo";
    }
    const data = extracted;
    const labels = {productType:"Product Type", clothingStyle:"Clothing Style", fabric:"Fabric Preference", colour:"Colour",
      size:"Size", special:"Special Requirements", material:"Material Preference", dimensions:"Dimensions", finish:"Colour/Finish", design:"Design Details"};
    results.innerHTML = source === "demo"
      ? '<span class="mn-sample-badge">LOCAL DEMONSTRATION EXTRACTION</span><p class="text-secondary-mn small mt-2">This is a rule-based fallback, not an LLM result. Configure a Gemini API key on the Flask server to enable real AI extraction. Review and correct every field.</p>'
      : '<span class="mn-status accepted">AI extraction completed</span><p class="text-secondary-mn small mt-2">Review and correct the extracted requirements. Nothing is submitted until you confirm.</p>';
    fieldsBox.innerHTML = requirementFields[category.value].map(([key,label]) => `
      <div class="mb-3"><label class="form-label fw-semibold small" for="f_${key}">${label}</label>
      <input class="form-control req-input" id="f_${key}" data-key="${key}" data-label="${label}" value="${esc(data[key] || "")}" placeholder="Not detected – please fill in" readonly></div>`).join("");
    actions.classList.remove("d-none");
    extractBtn.disabled = false; extractBtn.innerHTML = '<i class="bi bi-stars"></i> Extract Requirements with AI';
  });

  document.getElementById("editBtn").addEventListener("click", () => {
    fieldsBox.querySelectorAll(".req-input").forEach(i => i.removeAttribute("readonly"));
    const first = fieldsBox.querySelector(".req-input"); if (first) first.focus();
    alertBox("info", "You can now edit the requirements.");
  });

  document.getElementById("confirmBtn").addEventListener("click", async () => {
    const inputs = [...fieldsBox.querySelectorAll(".req-input")];
    const type = inputs.find(i => i.dataset.key === "productType");
    if (!type || !type.value.trim()) { if (type) type.classList.add("is-invalid"); alertBox("danger", "Product Type is required before you continue."); return; }
    const payload = {category:category.value, description:desc.value.trim(), requirements:{}};
    inputs.forEach(i => payload.requirements[i.dataset.label] = i.value.trim() || "Not specified");
    const btn = document.getElementById("confirmBtn"); btn.disabled = true;
    try {
      const res = await fetch("/api/requests", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)});
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not save your request.");
      payload.id = data.code; payload.dbId = data.request_id;
      sessionStorage.setItem("mnRequest", JSON.stringify(payload));
      alertBox("success", "Requirements confirmed and saved. Finding matching businesses…");
      setTimeout(() => window.location.href = "matched-businesses.html", 700);
    } catch (err) {
      alertBox("danger", esc(err.message || "Cannot save the request. Make sure Flask and MySQL are running."));
    } finally { btn.disabled = false; }
  });
  document.getElementById("cancelBtn").addEventListener("click", () => {
    if (confirm("Cancel this request? Your entries will be lost.")) window.location.href = "customer-dashboard.html";
  });
}
document.addEventListener("DOMContentLoaded", initCustomRequest);

/* ===== Page 05: Matched Businesses =====
   DEMONSTRATION ONLY: matching is done here with simple sample rules.
   Later, the Flask backend will return the matched businesses. */
const demoCustomerDistrict = "Kandy";          // sample customer location
const matchBusinessList = [
  { id: 1, name: "Sample Tailor Studio",  category: "Tailoring",   district: "Kandy",  city: "Kandy",      skills: ["shirt", "suit", "alterations"] },
  { id: 2, name: "Sample Stitch House",   category: "Tailoring",   district: "Matale", city: "Matale",     skills: ["dress", "uniform", "embroidery"] },
  { id: 3, name: "Sample Formal Wear",    category: "Tailoring",   district: "Kandy",  city: "Peradeniya", skills: ["suit", "trousers", "shirt"] },
  { id: 4, name: "Sample Wood Crafts",    category: "Woodworking", district: "Kandy",  city: "Peradeniya", skills: ["table", "chair", "cabinet"] },
  { id: 5, name: "Sample Timber Works",   category: "Woodworking", district: "Kandy",  city: "Katugastota", skills: ["bed", "wardrobe", "shelf"] },
  { id: 6, name: "Sample Carpentry Hub",  category: "Woodworking", district: "Galle",  city: "Galle",      skills: ["door", "desk", "table"] }
];

async function initMatchedBusinesses() {
  const list = document.getElementById("businessList");
  if (!list) return;                                  // not on this page
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const summary = document.getElementById("requestSummary");
  const sendBtn = document.getElementById("sendBtn");
  const msg = document.getElementById("matchMsg");
  const request = JSON.parse(sessionStorage.getItem("mnRequest") || "null");

  // Empty state: no request yet
  if (!request) {
    summary.innerHTML = "";
    sendBtn.classList.add("d-none");
    list.innerHTML = `<div class="col-12"><div class="mn-card mn-empty"><i class="bi bi-journal-x"></i>
      <p class="mt-2">You have no confirmed request yet.</p><a href="custom-request.html" class="btn btn-teal">Create a Custom Request</a></div></div>`;
    return;
  }

  // Request summary
  summary.innerHTML = `<h2 class="h5 mb-2">Your Request <span class="tag-cat mn-tag">${esc(request.category)}</span></h2>` +
    Object.entries(request.requirements).map(([k, v]) => `<span class="mn-tag">${esc(k)}: ${esc(v)}</span>`).join("");

  // 1) Real matching from MySQL (the request was saved by Flask)
  let matches = null, useServer = false;
  if (request.dbId) {
    try {
      const res = await fetch("/api/requests/" + request.dbId + "/matches");
      if (res.ok) { matches = (await res.json()).matches; useServer = true; }
      else if (res.status !== 404 && res.status !== 405) {
        let json = {}; try { json = await res.json(); } catch (e) { /* ignore */ }
        list.innerHTML = `<div class="col-12"><div class="alert alert-danger">${esc(json.message || "Could not load businesses.")}</div></div>`;
        sendBtn.classList.add("d-none"); return;
      }
    } catch (e) { /* no server */ }
  }
  // 2) No server: demonstration matching with sample businesses
  if (!matches) {
    const text = (request.description + " " + Object.values(request.requirements).join(" ")).toLowerCase();
    matches = matchBusinessList.filter(b => b.category === request.category).map(b => ({
      id: b.id, name: b.name, category: b.category, city: b.city, district: b.district, skills: b.skills,
      skillMatch: b.skills.some(s => text.includes(s)), locationMatch: b.district === demoCustomerDistrict
    }));
  }

  if (matches.length === 0) {
    list.innerHTML = '<div class="col-12"><div class="mn-card mn-empty"><i class="bi bi-shop"></i><p class="mt-2 mb-0">No matching businesses found yet. Businesses must register in this category first.</p></div></div>';
    sendBtn.classList.add("d-none");
    return;
  }

  const ind = (ok, label) => `<div class="mn-match ${ok ? "yes" : "no"}"><i class="bi ${ok ? "bi-check-circle-fill" : "bi-dash-circle"}"></i>${label}</div>`;
  list.innerHTML = matches.map(b => `
    <div class="col-md-6 col-xl-4">
      <div class="mn-card mn-biz-card h-100" id="card${b.id}">
        <div class="mn-biz-img">${b.profile_image
  ? `<img src="${esc(b.profile_image)}" alt="${esc(b.name)}">`
  : `<i class="bi ${b.category === "Tailoring" ? "bi-scissors" : "bi-hammer"}"></i>`}</div>
        <h3>${esc(b.name)}</h3>
        <span class="mn-tag">${esc(b.category)}</span>
        <p class="text-secondary-mn small mb-2"><i class="bi bi-geo-alt"></i> ${esc(b.city)}, ${esc(b.district)}</p>
        <div class="mb-3">${b.skills.length ? b.skills.map(s => `<span class="mn-tag">${esc(cap(s))}</span>`).join("") : '<span class="small text-secondary-mn">No skills listed yet</span>'}</div>
        <div class="d-grid gap-1 mb-3">${ind(true, "Category match")}${ind(b.skillMatch, "Skill match")}${ind(b.locationMatch, "Location match")}</div>
        <div class="d-flex justify-content-between align-items-center">
          <div class="form-check"><input class="form-check-input biz-check" type="checkbox" id="chk${b.id}" value="${b.id}"><label class="form-check-label" for="chk${b.id}">Select</label></div>
          <button class="btn btn-outline-navy btn-sm view-profile" data-id="${b.id}">View Profile</button>
        </div>
      </div>
    </div>`).join("");

  const selectedIds = () => [...document.querySelectorAll(".biz-check:checked")].map(c => Number(c.value));
  const refresh = () => {
    const n = selectedIds().length;
    sendBtn.disabled = n === 0;
    sendBtn.textContent = n ? `Send Request to Selected Businesses (${n})` : "Send Request to Selected Businesses";
    matches.forEach(b => document.getElementById("card" + b.id).classList.toggle("selected", document.getElementById("chk" + b.id).checked));
  };
  list.addEventListener("change", refresh);
  refresh();

  // View Profile (simple popup with the business details)
  list.addEventListener("click", e => {
    const btn = e.target.closest(".view-profile");
    if (!btn) return;
    const b = matches.find(x => x.id === Number(btn.dataset.id));
    document.getElementById("profileTitle").textContent = b.name;
    document.getElementById("profileBody").innerHTML =
      `<p><strong>Category:</strong> ${esc(b.category)}</p><p><strong>Location:</strong> ${esc(b.city)}, ${esc(b.district)}</p>
       <p><strong>Skills and services:</strong> ${b.skills.length ? esc(b.skills.map(cap).join(", ")) : "Not listed yet"}</p>`;
    new bootstrap.Modal(document.getElementById("profileModal")).show();
  });

  // Send: confirmation dialog, then save (MySQL) or demonstration success message
  const confirmModal = new bootstrap.Modal(document.getElementById("confirmModal"));
  sendBtn.addEventListener("click", () => {
    document.getElementById("confirmNames").innerHTML = selectedIds().map(id => `<li>${esc(matches.find(b => b.id === id).name)}</li>`).join("");
    confirmModal.show();
  });
  document.getElementById("confirmSend").addEventListener("click", async () => {
    const ids = selectedIds();
    const names = ids.map(id => matches.find(b => b.id === id).name);
    if (useServer) {
      let json = {}, ok = false;
      try {
        const res = await fetch("/api/requests/" + request.dbId + "/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ business_ids: ids }) });
        try { json = await res.json(); } catch (e) { /* ignore */ }
        ok = res.ok && json.success;
      } catch (e) { json.message = "Cannot reach the server."; }
      confirmModal.hide();
      if (!ok) { msg.innerHTML = `<div class="alert alert-danger">${esc(json.message || "Could not send the request.")}</div>`; window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    } else {
      sessionStorage.setItem("mnSentTo", JSON.stringify(names));
      const allReq = getMyRequests(), mineReq = allReq.find(r => r.id === request.id);
      if (mineReq) { mineReq.status = "Sent to Businesses"; mineReq.sentTo = names; saveMyRequests(allReq); }
      confirmModal.hide();
    }
    document.querySelectorAll(".biz-check").forEach(c => c.disabled = true);
    sendBtn.disabled = true;
    msg.innerHTML = `<div class="alert alert-success">Request sent to ${names.length} business(es)${useServer ? "" : " (demonstration)"}. They can now respond with quotations.
      <a class="mn-link" href="my-requests.html">View My Requests</a></div>`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
document.addEventListener("DOMContentLoaded", initMatchedBusinesses);

/* ===== Shared demonstration data: quotations and orders (kept in sessionStorage) =====
   Later, the Flask + MySQL backend will store and return these. */
const orderSteps = ["Order Confirmed", "In Progress", "Ready for Collection", "Collected"];
const money = n => "LKR " + Number(n).toLocaleString();
const fmtDate = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString(); };

function getQuotes() {
  let q = JSON.parse(sessionStorage.getItem("mnQuotes") || "null");
  if (!q) {
    q = [
      { id: 1, business: "Sample Tailor Studio", product: "Formal blue cotton shirt, size M", price: 4500,  days: 7,  validity: "7 days",  notes: "Includes one free fitting adjustment.", status: "Pending" },
      { id: 2, business: "Sample Formal Wear",   product: "Formal blue cotton shirt, size M", price: 5200,  days: 5,  validity: "5 days",  notes: "Premium cotton, faster delivery.",      status: "Pending" },
      { id: 3, business: "Sample Stitch House",  product: "Formal blue cotton shirt, size M", price: 3800,  days: 10, validity: "14 days", notes: "Standard stitching.",                   status: "Pending" }
    ];
    sessionStorage.setItem("mnQuotes", JSON.stringify(q));
  }
  return q;
}
const saveQuotes = q => sessionStorage.setItem("mnQuotes", JSON.stringify(q));

function getOrders() {
  let o = JSON.parse(sessionStorage.getItem("mnOrders") || "null");
  if (!o) {
    o = [{ id: "ORD-1001", business: "Sample Wood Crafts", product: "Teak table 120 x 60 cm", amount: 28000, orderDate: addDays(-3), expected: addDays(11), step: 1 }];
    sessionStorage.setItem("mnOrders", JSON.stringify(o));
  }
  return o;
}
const saveOrders = o => sessionStorage.setItem("mnOrders", JSON.stringify(o));

function timelineHtml(step) {
  return '<div class="mn-timeline">' + orderSteps.map((s, i) =>
    `<div class="mn-tstep ${i <= step ? "done" : ""}"><div class="dot">${i <= step ? '<i class="bi bi-check-lg"></i>' : i + 1}</div>${s}</div>`).join("") + "</div>";
}
const statusClass = s => ({ Pending: "pending", Accepted: "accepted", Rejected: "rejected", Closed: "closed" }[s] || "pending");

/* ===== Page 06: Customer Quotations ===== */
async function initQuotations() {
  const list = document.getElementById("quoteList");
  if (!list) return;
  const msg = document.getElementById("quoteMsg");
  const compareBtn = document.getElementById("compareBtn");
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let quotes = [], useServer = false, pendingAction = null;
  try {
    const res = await fetch("/api/customer/quotations");
    if (!res.ok) throw new Error("Could not load quotations.");
    quotes = (await res.json()).quotations || []; useServer = true;
  } catch (e) {
    quotes = getQuotes();
    msg.innerHTML = '<div class="alert alert-warning">Demonstration data is being shown. Open this page through Flask to load real quotations.</div>';
  }
  function checked() { return [...list.querySelectorAll(".cmp:checked")].map(x => Number(x.value)); }
  function updateCompare() {
    const n = checked().length;
    compareBtn.disabled = n < 2;
    compareBtn.textContent = n >= 2 ? `Compare Quotations (${n})` : "Compare Quotations (select 2 or more)";
  }
  function render() {
    if (!quotes.length) {
      list.innerHTML = '<div class="col-12"><div class="mn-card mn-empty"><i class="bi bi-receipt"></i><p class="mt-2 mb-0">No quotations received yet.</p></div></div>';
      compareBtn.classList.add("d-none"); return;
    }
    compareBtn.classList.remove("d-none");
    list.innerHTML = `<div class="col-12"><div class="mn-card p-0 overflow-hidden"><div class="table-responsive"><table class="table mn-qtable align-middle mb-0">
      <thead><tr><th></th><th>Business</th><th>Price</th><th>Completion</th><th>Validity</th><th>Status</th><th>Actions</th></tr></thead><tbody>` +
      quotes.map(q => `<tr>
        <td>${q.status === "Pending" ? `<input class="form-check-input cmp" type="checkbox" id="cmp${q.id}" value="${q.id}" aria-label="Add to comparison">` : ""}</td>
        <td><div class="qb">${esc(q.business)}</div><div class="small text-secondary-mn">${esc(q.product)}${q.request_code ? " · " + esc(q.request_code) : ""}</div></td>
        <td class="fw-bold text-nowrap">${money(q.price)}</td>
        <td class="text-nowrap">${q.days} days</td>
        <td class="text-nowrap">${esc(q.validity || (q.validity_days + " days"))}</td>
        <td><span class="mn-status ${statusClass(q.status)}">${esc(q.status)}</span></td>
        <td class="text-nowrap"><button class="btn btn-outline-navy btn-sm act" data-act="view" data-id="${q.id}">View</button>
          ${q.status === "Pending" ? ` <button class="btn btn-teal btn-sm act" data-act="accept" data-id="${q.id}">Accept</button> <button class="btn btn-outline-navy btn-sm act" data-act="reject" data-id="${q.id}">Reject</button>` : ""}</td>
      </tr>`).join("") + `</tbody></table></div></div></div>`;
    updateCompare();
  }
  const detailModal = new bootstrap.Modal(document.getElementById("detailModal"));
  const compareModal = new bootstrap.Modal(document.getElementById("compareModal"));
  const confirmModal = new bootstrap.Modal(document.getElementById("qConfirmModal"));
  list.addEventListener("change", updateCompare);
  list.addEventListener("click", e => {
    const b = e.target.closest(".act"); if (!b) return;
    const q = quotes.find(x => Number(x.id) === Number(b.dataset.id)); if (!q) return;
    if (b.dataset.act === "view") {
      document.getElementById("detailTitle").textContent = q.business;
      document.getElementById("detailBody").innerHTML = `<p><strong>Request:</strong> ${esc(q.request_code || "")}</p><p><strong>Product:</strong> ${esc(q.product)}</p><p><strong>Price:</strong> ${money(q.price)}</p><p><strong>Completion:</strong> ${q.days} days</p><p><strong>Validity:</strong> ${esc(q.validity || (q.validity_days + " days"))}</p><p><strong>Notes:</strong> ${esc(q.notes || "None")}</p><p class="mb-0"><strong>Status:</strong> ${esc(q.status)}</p>`;
      detailModal.show(); return;
    }
    pendingAction = { type: b.dataset.act, id: Number(q.id) };
    const accept = pendingAction.type === "accept";
    document.getElementById("qConfirmTitle").textContent = accept ? "Accept this quotation?" : "Reject this quotation?";
    document.getElementById("qConfirmText").textContent = accept
      ? `You are accepting ${q.business} for ${money(q.price)}. Other pending quotations for this request will be closed and an order will be created.`
      : `You are rejecting the quotation from ${q.business}.`;
    confirmModal.show();
  });
  compareBtn.addEventListener("click", () => {
    const selected = quotes.filter(q => checked().includes(Number(q.id)));
    if (selected.length < 2) return;
    const cheapest = Math.min(...selected.map(q => Number(q.price))), fastest = Math.min(...selected.map(q => Number(q.days)));
    const rows = [["Quoted Price", q => money(q.price) + (Number(q.price) === cheapest ? ' <span class="mn-status accepted">Lowest</span>' : "")],
      ["Completion Time", q => q.days + " days" + (Number(q.days) === fastest ? ' <span class="mn-status accepted">Fastest</span>' : "")],
      ["Validity", q => esc(q.validity || (q.validity_days + " days"))], ["Notes", q => esc(q.notes || "None")]];
    document.getElementById("compareBody").innerHTML = `<div class="table-responsive"><table class="table align-middle"><thead><tr><th></th>${selected.map(q => `<th>${esc(q.business)}</th>`).join("")}</tr></thead><tbody>${rows.map(([label, value]) => `<tr><th>${label}</th>${selected.map(q => `<td>${value(q)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    compareModal.show();
  });
  document.getElementById("qConfirmYes").addEventListener("click", async () => {
    if (!pendingAction) return;
    const action = pendingAction.type, id = pendingAction.id;
    if (useServer) {
      let result = {};
      try {
        const res = await fetch(`/api/quotations/${id}/decision`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({action})});
        result = await res.json();
        if (!res.ok || !result.success) throw new Error(result.message || "Could not update quotation.");
      } catch (err) {
        msg.innerHTML = `<div class="alert alert-danger">${esc(err.message || "Server error.")}</div>`;
        confirmModal.hide(); return;
      }
      msg.innerHTML = `<div class="alert alert-success">${esc(result.message)} ${action === "accept" ? '<a class="mn-link" href="orders.html">View My Orders</a>' : ""}</div>`;
      const res = await fetch("/api/customer/quotations"); quotes = (await res.json()).quotations || [];
    } else {
      const q = quotes.find(x => Number(x.id) === id);
      if (action === "accept") { quotes.filter(x => x.request_id === q.request_id && x.status === "Pending").forEach(x => x.status = "Closed"); q.status = "Accepted"; }
      else q.status = "Rejected";
      saveQuotes(quotes);
      msg.innerHTML = '<div class="alert alert-warning">Demonstration quotation updated.</div>';
    }
    pendingAction = null; confirmModal.hide(); render();
  });
  render();
}

/* ===== Page 07: Customer Orders ===== */
async function initOrders() {
  const box = document.getElementById("orderList");
  if (!box) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let orders = [];
  try {
    const res = await fetch("/api/customer/orders");
    if (!res.ok) throw new Error("Could not load orders.");
    orders = (await res.json()).orders || [];
  } catch (e) {
    orders = getOrders();
    box.innerHTML = '<div class="alert alert-warning">Demonstration data is being shown. Open this page through Flask to load real orders.</div>';
  }
  if (!orders.length) {
    box.innerHTML += '<div class="mn-card mn-empty"><i class="bi bi-box-seam"></i><p class="mt-2 mb-0">You have no orders yet.</p></div>'; return;
  }
  box.innerHTML += orders.map(o => `
    <div class="mn-card mb-4">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 class="h5 mb-0">${esc(o.id)}</h2><span class="mn-status ${o.step === 3 ? "done" : "progress"}">${esc(orderSteps[o.step])}</span>
      </div>
      <div class="row g-3 small">
        <div class="col-sm-6 col-lg-3"><div class="text-secondary-mn">Business</div><strong>${esc(o.business)}</strong></div>
        <div class="col-sm-6 col-lg-3"><div class="text-secondary-mn">Product</div><strong>${esc(o.product)}</strong></div>
        <div class="col-sm-6 col-lg-2"><div class="text-secondary-mn">Accepted Amount</div><strong>${money(o.amount)}</strong></div>
        <div class="col-sm-6 col-lg-2"><div class="text-secondary-mn">Order Date</div><strong>${fmtDate(o.orderDate)}</strong></div>
        <div class="col-sm-6 col-lg-2"><div class="text-secondary-mn">Expected Completion</div><strong>${fmtDate(o.expected)}</strong></div>
      </div>${timelineHtml(o.step)}
      <p class="small text-secondary-mn mb-0">Request: ${esc(o.request_code || "")}</p>
    </div>`).join("");
}
document.addEventListener("DOMContentLoaded", () => { initQuotations(); initOrders(); });

/* ===== Business owner pages (sample data in sessionStorage, no backend) ===== */
function getBizProfile() {
  let p = JSON.parse(sessionStorage.getItem("mnBizProfile") || "null");
  if (!p) {
    p = { ownerName: "Sample Owner", businessName: "Sample Tailor Studio", email: "business@example.com", phone: "0771234567",
          category: "Tailoring", district: "Kandy", city: "Kandy", skills: "Shirts, Suits, Alterations", description: "Custom tailoring for men and women." };
    sessionStorage.setItem("mnBizProfile", JSON.stringify(p));
  }
  return p;
}
function getBizRequests() {
  let r = JSON.parse(sessionStorage.getItem("mnBizRequests") || "null");
  if (!r) {
    r = [
      { id: "REQ-2001", category: "Tailoring", description: "Formal blue cotton shirt, size M, long sleeves.", req: { "Product Type": "Shirt", "Fabric": "Cotton", "Colour": "Blue", "Size": "M" }, date: addDays(-1), status: "New" },
      { id: "REQ-2002", category: "Tailoring", description: "Two school uniforms: white shirt and navy skirt.", req: { "Product Type": "Uniform", "Colour": "White / Navy", "Size": "S" }, date: addDays(-2), status: "New" },
      { id: "REQ-2003", category: "Tailoring", description: "Maroon silk saree blouse for a wedding.", req: { "Product Type": "Blouse", "Fabric": "Silk", "Colour": "Maroon" }, date: addDays(-4), status: "New" }
    ];
    sessionStorage.setItem("mnBizRequests", JSON.stringify(r));
  }
  return r;
}
const saveBizRequests = r => sessionStorage.setItem("mnBizRequests", JSON.stringify(r));
const getBizQuotes = () => JSON.parse(sessionStorage.getItem("mnBizQuotes") || "[]");
const reqTags = req => Object.entries(req).map(([k, v]) => `<span class="mn-tag">${k}: ${v}</span>`).join("");
const reqStatusClass = s => ({ New: "pending", Accepted: "accepted", Quoted: "progress", Rejected: "rejected" }[s] || "pending");

/* Business Dashboard */
async function initBizDashboard() {
  const nameEl = document.getElementById("bizName");
  if (!nameEl) return;
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let name, stats, recent;
  try {                                               // real data from Flask + MySQL
    const res = await fetch("/api/business/dashboard");
    if (res.ok) { const d = await res.json(); name = d.business_name; stats = d.stats; recent = d.recent; }
  } catch (e) { /* no server */ }
  if (!stats) {                                       // demonstration data
    const reqs = getBizRequests();
    name = getBizProfile().businessName;
    stats = { new: reqs.filter(r => r.status === "New").length, accepted: reqs.filter(r => r.status === "Accepted" || r.status === "Quoted").length,
              quoted: getBizQuotes().length, active: getOrders().filter(o => o.step < 3).length };
    recent = reqs.slice(0, 3);
  }
  nameEl.textContent = name;
  document.getElementById("statNew").textContent = stats.new;
  document.getElementById("statAccepted").textContent = stats.accepted;
  document.getElementById("statQuoted").textContent = stats.quoted;
  document.getElementById("statActive").textContent = stats.active;
  document.getElementById("recentRequests").innerHTML = recent.length === 0 ? '<p class="text-secondary-mn mb-0">No incoming requests yet.</p>' : recent.map(r => `
    <div class="mn-notice"><i class="bi bi-inbox"></i><div class="flex-grow-1"><strong>${esc(r.id)}</strong> · ${esc(r.category)}
      <span class="mn-status ${reqStatusClass(r.status)} ms-2">${esc(r.status)}</span><div class="small text-secondary-mn">${esc(r.description)}</div></div>
      <a class="btn btn-outline-navy btn-sm align-self-center" href="incoming-requests.html">View</a></div>`).join("");
}

/* Incoming Requests */
async function initIncoming() {
  const list = document.getElementById("incomingList");
  if (!list) return;
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const msg = document.getElementById("incomingMsg");
  let reqs = [], useServer = false, pending = null;
  async function loadReqs() {
    try {
      const res = await fetch("/api/business/requests");
      if (res.ok) { reqs = (await res.json()).requests; useServer = true; return; }
    } catch (e) { /* no server */ }
    reqs = getBizRequests(); useServer = false;
  }
  const detail = new bootstrap.Modal(document.getElementById("reqDetailModal"));
  const confirmModal = new bootstrap.Modal(document.getElementById("reqConfirmModal"));
  const tags = req => Object.entries(req).map(([k, v]) => `<span class="mn-tag">${esc(k)}: ${esc(v)}</span>`).join("");
  function render() {
    if (reqs.length === 0) { list.innerHTML = '<div class="mn-card mn-empty"><i class="bi bi-inbox"></i><p class="mt-2 mb-0">No incoming requests yet.</p></div>'; return; }
    list.innerHTML = reqs.map(r => `
      <div class="mn-card mb-3"><div class="d-flex gap-3">
        <div class="mn-req-img" title="Customer">${r.profile_image
  ? `<img src="${esc(r.profile_image)}" alt="Customer photo">`
  : `<i class="bi bi-person"></i>`}</div>
        <div class="flex-grow-1">
          <div class="d-flex flex-wrap justify-content-between gap-2"><h2 class="h6 mb-1">${esc(r.id)} <span class="mn-tag">${esc(r.category)}</span></h2><span class="mn-status ${reqStatusClass(r.status)}">${esc(r.status)}</span></div>
          <p class="mb-2">${esc(r.description)}</p><div class="mb-2">${tags(r.req)}</div>
          <div class="small text-secondary-mn mb-3">Requested on ${fmtDate(r.date)}</div>
          <div class="d-flex flex-wrap gap-2">
            <button class="btn btn-outline-navy btn-sm ract" data-a="view" data-id="${esc(r.id)}">View Details</button>
            ${r.status === "New" ? `<button class="btn btn-teal btn-sm ract" data-a="accept" data-id="${esc(r.id)}">Accept Request</button><button class="btn btn-outline-navy btn-sm ract" data-a="reject" data-id="${esc(r.id)}">Reject Request</button>` : ""}
            ${r.status === "Accepted" ? `<a class="btn btn-teal btn-sm" href="business-quotation.html?id=${encodeURIComponent(r.id)}">Submit Quotation</a>` : ""}
          </div></div></div></div>`).join("");
  }
  list.addEventListener("click", e => {
    const b = e.target.closest(".ract"); if (!b) return;
    const r = reqs.find(x => x.id === b.dataset.id);
    if (b.dataset.a === "view") {
      document.getElementById("reqDetailTitle").textContent = r.id;
      document.getElementById("reqDetailBody").innerHTML = `<p><strong>Category:</strong> ${esc(r.category)}</p><p><strong>Description:</strong> ${esc(r.description)}</p><p><strong>Requirements:</strong><br>${tags(r.req)}</p><p class="mb-0"><strong>Date:</strong> ${fmtDate(r.date)}</p>`;
      detail.show();
    } else {
      pending = { a: b.dataset.a, id: r.id };
      document.getElementById("reqConfirmText").textContent = (pending.a === "accept" ? "Accept " : "Reject ") + r.id + "?";
      confirmModal.show();
    }
  });
  document.getElementById("reqConfirmYes").addEventListener("click", async () => {
    const r = reqs.find(x => x.id === pending.id);
    if (useServer) {
      let json = {}, ok = false;
      try {
        const res = await fetch(`/api/business/requests/${r.rid}/respond`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: pending.a }) });
        try { json = await res.json(); } catch (e) { /* ignore */ }
        ok = res.ok && json.success;
      } catch (e) { json.message = "Cannot reach the server."; }
      confirmModal.hide();
      if (!ok) { msg.innerHTML = `<div class="alert alert-danger">${esc(json.message || "Could not save your answer.")}</div>`; await loadReqs(); render(); return; }
      await loadReqs();
    } else {
      r.status = pending.a === "accept" ? "Accepted" : "Rejected";
      saveBizRequests(reqs); confirmModal.hide();
    }
    render();
    msg.innerHTML = pending.a === "accept" ? `<div class="alert alert-success">${esc(pending.id)} accepted. You can now submit a quotation.</div>` : `<div class="alert alert-warning">${esc(pending.id)} rejected.</div>`;
  });
  await loadReqs();
  render();
}

/* Business Quotation Submission (+ list of submitted quotations) */
async function initBizQuotation() {
  const form = document.getElementById("bizQuoteForm");
  if (!form) return;
  const sel = document.getElementById("reqSelect"), info = document.getElementById("reqInfo");
  const msg = document.getElementById("bizQuoteMsg");
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let reqs = [], submitted = [];
  try {
    const [rres, qres] = await Promise.all([fetch("/api/business/accepted-requests"), fetch("/api/business/quotations")]);
    if (!rres.ok || !qres.ok) throw new Error("Could not load business quotations.");
    reqs = (await rres.json()).requests || [];
    submitted = (await qres.json()).quotations || [];
  } catch (e) {
    reqs = getBizRequests().filter(r => r.status === "Accepted").map((r,i) => ({recipient_id:i+1, id:r.id, category:r.category, description:r.description, requirements:r.req}));
    submitted = getBizQuotes();
    msg.innerHTML = '<div class="alert alert-warning">Demonstration data is being shown. Open this page through Flask to submit real quotations.</div>';
  }
  function renderSubmitted() {
    const target = document.getElementById("submittedList");
    target.innerHTML = submitted.length === 0 ? '<p class="text-secondary-mn mb-0">No quotations submitted yet.</p>' :
      '<div class="table-responsive"><table class="table align-middle mb-0"><thead><tr><th>Request</th><th>Price</th><th>Time</th><th>Validity</th><th>Status</th></tr></thead><tbody>' +
      submitted.map(q => `<tr><td>${esc(q.request_code || q.reqId || "")}</td><td>${money(q.price)}</td><td>${q.days} days</td><td>${esc(q.validity || (q.validity_days + " days"))}</td><td>${esc(q.status || "Submitted")}</td></tr>`).join("") + "</tbody></table></div>";
  }
  renderSubmitted();
  if (!reqs.length) {
    form.innerHTML = '<div class="mn-empty"><i class="bi bi-inbox"></i><p class="mt-2">No accepted requests available for quotation.</p><a href="incoming-requests.html" class="btn btn-teal">Go to Incoming Requests</a></div>';
    info.innerHTML = ""; return;
  }
  const wanted = new URLSearchParams(location.search).get("id");
  sel.innerHTML = reqs.map(r => `<option value="${r.recipient_id}" ${r.id === wanted ? "selected" : ""}>${esc(r.id)} – ${esc(r.description)}</option>`).join("");
  const showInfo = () => {
    const r = reqs.find(x => String(x.recipient_id) === sel.value); if (!r) { info.innerHTML = ""; return; }
    info.innerHTML = `<p class="mb-1"><strong>${esc(r.id)}</strong> <span class="mn-tag">${esc(r.category)}</span></p><p class="mb-2">${esc(r.description)}</p>` +
      Object.entries(r.requirements || {}).map(([k,v]) => `<span class="mn-tag">${esc(k)}: ${esc(v)}</span>`).join(" ");
  };
  sel.addEventListener("change", showInfo); showInfo();
  document.getElementById("cancelQuote").addEventListener("click", () => window.location.href = "incoming-requests.html");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = id => form.querySelector("#" + id);
    let valid = true;
    ["price","days","qdesc","validity"].forEach(id => {
      const bad = !f(id).value.trim() || ((id === "price" || id === "days") && Number(f(id).value) <= 0);
      f(id).classList.toggle("is-invalid", bad); if (bad) valid = false;
    });
    if (!valid) { msg.innerHTML = '<div class="alert alert-danger">Please fill in all required fields with valid values.</div>'; return; }
    const payload = {recipient_id:Number(sel.value), price:Number(f("price").value), description:f("qdesc").value.trim(),
      days:Number(f("days").value), validity_days:Number(f("validity").value.split(" ")[0]), notes:f("notes").value.trim()};
    const submit = form.querySelector('button[type="submit"]'); submit.disabled = true;
    try {
      const res = await fetch("/api/business/quotations", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)});
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Quotation could not be submitted.");
      msg.innerHTML = '<div class="alert alert-success">Quotation submitted successfully. The customer has been notified.</div>';
      form.reset();
      const [rres,qres] = await Promise.all([fetch("/api/business/accepted-requests"), fetch("/api/business/quotations")]);
      reqs = (await rres.json()).requests || []; submitted = (await qres.json()).quotations || [];
      renderSubmitted();
      if (!reqs.length) { form.innerHTML = '<div class="mn-empty"><p>No more accepted requests are waiting for a quotation.</p><a href="business-dashboard.html" class="btn btn-teal">Back to Dashboard</a></div>'; info.innerHTML=""; }
      else { sel.innerHTML = reqs.map(r => `<option value="${r.recipient_id}">${esc(r.id)} – ${esc(r.description)}</option>`).join(""); showInfo(); }
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${esc(err.message || "Server error.")}</div>`;
    } finally { submit.disabled = false; }
  });
}

async function initBizOrders() {
  const box = document.getElementById("bizOrderList");
  if (!box) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let orders = [], useServer = false;
  try {
    const res = await fetch("/api/business/orders");
    if (!res.ok) throw new Error("Could not load orders.");
    orders = (await res.json()).orders || []; useServer = true;
  } catch (e) {
    orders = getOrders();
    box.innerHTML = '<div class="alert alert-warning">Demonstration data is being shown. Open this page through Flask to load real orders.</div>';
  }
  const detail = new bootstrap.Modal(document.getElementById("orderDetailModal"));
  function render() {
    if (!orders.length) { box.innerHTML += '<div class="mn-card mn-empty"><i class="bi bi-box-seam"></i><p class="mt-2 mb-0">No confirmed orders yet.</p></div>'; return; }
    box.innerHTML += orders.map((o,i) => `
      <div class="mn-card mb-4"><div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h2 class="h5 mb-0">${esc(o.id)} · ${esc(o.product)}</h2><span class="mn-status ${o.step === 3 ? "done" : "progress"}">${esc(orderSteps[o.step])}</span></div>
        <p class="small text-secondary-mn mb-0">${money(o.amount)} · Expected ${fmtDate(o.expected)}</p>${timelineHtml(o.step)}
        <div class="d-flex flex-wrap gap-2 mt-3">
          <button class="btn btn-outline-navy btn-sm oact" data-a="view" data-i="${i}">View Order Details</button>
          ${o.step === 0 ? `<button class="btn btn-teal btn-sm oact" data-a="progress" data-i="${i}">Mark In Progress</button>` : ""}
          ${o.step === 1 ? `<button class="btn btn-teal btn-sm oact" data-a="ready" data-i="${i}">Mark as Ready for Collection</button>` : ""}
          ${o.step === 2 ? `<button class="btn btn-teal btn-sm oact" data-a="collected" data-i="${i}">Mark as Collected</button>` : ""}
        </div></div>`).join("");
  }
  box.addEventListener("click", async e => {
    const b = e.target.closest(".oact"); if (!b) return;
    const o = orders[Number(b.dataset.i)]; if (!o) return;
    if (b.dataset.a === "view") {
      document.getElementById("orderDetailBody").innerHTML = `<p><strong>Order:</strong> ${esc(o.id)}</p><p><strong>Request:</strong> ${esc(o.request_code || "")}</p><p><strong>Customer product:</strong> ${esc(o.product)}</p><p><strong>Amount:</strong> ${money(o.amount)}</p><p><strong>Order date:</strong> ${fmtDate(o.orderDate)}</p><p class="mb-0"><strong>Expected:</strong> ${fmtDate(o.expected)}</p>`;      document.getElementById("orderDetailBody").innerHTML = `<p><strong>Order:</strong> ${esc(o.id)}</p><p><strong>Request:</strong> ${esc(o.request_code || "")}</p><p><strong>Customer product:</strong> ${esc(o.product)}</p><p><strong>Customer:</strong> ${esc(o.customerName)}<br><strong>Phone:</strong> ${esc(o.customerPhone)}<br><strong>Address:</strong> ${esc(o.customerAddress)}</p><p><strong>Amount:</strong> ${money(o.amount)}</p><p><strong>Order date:</strong> ${fmtDate(o.orderDate)}</p><p class="mb-0"><strong>Expected:</strong> ${fmtDate(o.expected)}</p>`;
      detail.show(); return;
    }
    const next = {progress:"in_progress", ready:"ready", collected:"collected"}[b.dataset.a];
    const labels = {in_progress:"In Progress", ready:"Ready for Collection", collected:"Collected"};
    if (!window.confirm(`Update ${o.id} to ${labels[next]}?`)) return;
    if (useServer) {
      try {
        const res = await fetch(`/api/business/orders/${o.order_id}/status`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({status:next})});
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || "Could not update order.");
      } catch (err) { alert(err.message || "Server error."); return; }
      const res = await fetch("/api/business/orders"); orders = (await res.json()).orders || [];
      box.innerHTML = ""; render();
    } else {
      o.step = {progress:1, ready:2, collected:3}[b.dataset.a]; saveOrders(orders); box.innerHTML = ""; render();
    }
  });
  render();
}

/* Business Profile */
async function initBizProfile() {
  const form = document.getElementById("profileForm");
  if (!form) return;
  const inputs = [...form.querySelectorAll("input, select, textarea")], msg = document.getElementById("profileMsg");
  let p = null, useServer = false;
  try {                                               // real profile from MySQL
    const res = await fetch("/api/business/profile");
    if (res.ok) { p = (await res.json()).profile; useServer = true; }
  } catch (e) { /* no server */ }
  if (!p) p = getBizProfile();
  inputs.forEach(i => { i.value = p[i.id] || ""; i.disabled = true; });
  const locked = ["email", "category"];               // these cannot be changed on this page when connected to MySQL
  const saveBtn = document.getElementById("saveProfile");
  document.getElementById("editProfile").addEventListener("click", () => {
    inputs.forEach(i => i.disabled = useServer && locked.includes(i.id));
    saveBtn.classList.remove("d-none"); inputs[0].focus();
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const bad = inputs.filter(i => i.required && i.value.trim() === "");
    inputs.forEach(i => i.classList.toggle("is-invalid", bad.includes(i)));
    if (bad.length) { msg.innerHTML = '<div class="alert alert-danger">Please fill in the required fields.</div>'; return; }
    const values = {}; inputs.forEach(i => values[i.id] = i.value.trim());
    if (useServer) {
      let json = {}, ok = false;
      try {
        const res = await fetch("/api/business/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
        try { json = await res.json(); } catch (err) { /* ignore */ }
        ok = res.ok && json.success;
      } catch (err) { json.message = "Cannot reach the server."; }
      if (!ok) { msg.innerHTML = `<div class="alert alert-danger">${(json.message || "Could not save.").replace(/</g, "&lt;")}</div>`; return; }
    } else {
      inputs.forEach(i => p[i.id] = values[i.id]);
      sessionStorage.setItem("mnBizProfile", JSON.stringify(p));
    }
    inputs.forEach(i => i.disabled = true); saveBtn.classList.add("d-none");
    msg.innerHTML = '<div class="alert alert-success">Profile saved' + (useServer ? "." : " (demonstration).") + '</div>';
  });
}
document.addEventListener("DOMContentLoaded", () => { initBizDashboard(); initIncoming(); initBizQuotation(); initBizOrders(); initBizProfile(); });

/* ===== Customer profile, password and admin (sample data in sessionStorage) ===== */
function getCustomerProfile() {
  let p = JSON.parse(sessionStorage.getItem("mnCustomer") || "null");
  if (!p) {
    p = { fullName: sampleCustomer.name, email: "customer@example.com", phone: "0771234567", address: "Kandy, Central Province" };
    sessionStorage.setItem("mnCustomer", JSON.stringify(p));
  }
  return p;
}

// Change Password form (settings page and admin dashboard)
async function sendJSON(url, method, data) {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
    const json = await res.json();
    return { ...json, ok: res.ok && json.success };
  } catch (e) { return { ok: false, message: "Cannot reach the server. Check that Flask is running." }; }
}
function noticeHTML(ok, text) {
  return `<div class="alert alert-${ok ? "success" : "danger"} mb-3">${escapeHTML(text)}</div>`;
}
function initPasswordForm(formId) {
  const form = document.getElementById(formId);
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const cur = form.querySelector(".pw-cur"), nw = form.querySelector(".pw-new"), cf = form.querySelector(".pw-conf");
    const box = form.querySelector(".pw-msg");
    if (!cur.value || nw.value.length < 8 || nw.value !== cf.value) {
      box.innerHTML = noticeHTML(false, "Enter your current password, then the same new password twice (at least 8 characters).");
      return;
    }
    const r = await sendJSON("/api/account/password", "POST", { current: cur.value, new: nw.value });
    box.innerHTML = noticeHTML(r.ok, r.message || "Could not change the password.");
    if (r.ok) form.reset();
  });
}

/* Profile and Settings (customer and business) */
async function initCustomerSettings() {
  const form = document.getElementById("custProfileForm");
  if (!form) return;
  initPasswordForm("pwForm");
  const me = await sendJSON("/api/me", "GET");
  if (me.role === "business") {            // business menu and profile card
    const menu = document.getElementById("bizMenu").innerHTML;
    document.querySelectorAll(".mn-sidebar, #mobileMenu .offcanvas-body").forEach(el => el.innerHTML = menu);
    document.querySelector(".mn-bell").href = "business-dashboard.html";
    form.classList.add("d-none");
    document.getElementById("bizProfileCard").classList.remove("d-none");
    return;
  }
  const inputs = [...form.querySelectorAll("input")], msg = document.getElementById("custMsg");
  const save = document.getElementById("custSave"), edit = document.getElementById("custEdit");
  inputs.forEach(i => i.disabled = true);
  const r = await sendJSON("/api/customer/profile", "GET");
  if (!r.ok) { edit.disabled = true; msg.innerHTML = noticeHTML(false, r.message || "Could not load your profile."); return; }
  inputs.forEach(i => i.value = r.profile[i.id] || "");
  edit.addEventListener("click", () => { inputs.forEach(i => i.disabled = false); save.classList.remove("d-none"); inputs[0].focus(); });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const values = {}; inputs.forEach(i => values[i.id] = i.value.trim());
    const res = await sendJSON("/api/customer/profile", "PUT", values);
    msg.innerHTML = noticeHTML(res.ok, res.message || "Could not save.");
    if (res.ok) { inputs.forEach(i => i.disabled = true); save.classList.add("d-none"); fillUserBar(values.fullName, document.getElementById("profileAvatar").style.backgroundImage.slice(5, -2)); }
  });
}

/* Admin Dashboard: simple management tables with View / Edit / Activate-Deactivate */
function getAdminData() {
  let d = JSON.parse(sessionStorage.getItem("mnAdmin") || "null");
  if (!d) {
    d = {
      customers: [
        { name: "Sample Customer", email: "customer@example.com", phone: "0771234567", status: "Active" },
        { name: "Sample Buyer", email: "buyer@example.com", phone: "0712345678", status: "Active" },
        { name: "Sample Client", email: "client@example.com", phone: "0701234567", status: "Inactive" }
      ],
      owners: [
        { name: "Sample Owner", email: "business@example.com", business: "Sample Tailor Studio", status: "Active" },
        { name: "Sample Carpenter", email: "wood@example.com", business: "Sample Wood Crafts", status: "Active" }
      ],
      profiles: [
        { business: "Sample Tailor Studio", category: "Tailoring", location: "Kandy", status: "Active" },
        { business: "Sample Wood Crafts", category: "Woodworking", location: "Peradeniya", status: "Active" },
        { business: "Sample Stitch House", category: "Tailoring", location: "Matale", status: "Inactive" }
      ],
      categories: [{ name: "Tailoring", status: "Active" }, { name: "Woodworking", status: "Active" }]
    };
    sessionStorage.setItem("mnAdmin", JSON.stringify(d));
  }
  return d;
}

function initAdmin() {
  const dash = document.getElementById("adminDashboard");
  if (!dash) return;
  let useServer = false;                 // true = real MySQL data through Flask; false = demonstration data
  let data = {};
  let current = null;                    // {sec, i} of the row being viewed / edited / toggled
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tableIds = { customers: "tblCustomers", owners: "tblOwners", profiles: "tblProfiles", categories: "tblCategories" };
  const demoCols = { customers: ["name", "email", "phone"], owners: ["name", "email", "business"], profiles: ["business", "category", "location"], categories: ["name"] };
  const serverCols = { customers: ["name", "email", "phone"], owners: ["name", "email", "business"], profiles: ["business", "category", "city", "district"], categories: ["name"] };
  const serverEditable = { customers: ["name", "email", "phone"], owners: ["name", "email", "business"], profiles: ["business", "city", "district"], categories: ["name"] };
  const cols = sec => (useServer ? serverCols : demoCols)[sec];
  const editable = sec => useServer ? serverEditable[sec] : demoCols[sec];
  const detail = new bootstrap.Modal(document.getElementById("adminModal"));
  const confirmModal = new bootstrap.Modal(document.getElementById("adminConfirm"));

  async function post(url, body) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let json = {}; try { json = await res.json(); } catch (e) { /* ignore */ }
    return { ok: res.ok && json.success, message: json.message || "Server error. Please try again." };
  }

  function setStats(st) {
    document.getElementById("aCustomers").textContent = st ? st.customers : data.customers.length;
    document.getElementById("aBusinesses").textContent = st ? st.businesses : data.profiles.length;
    document.getElementById("aRequests").textContent = st ? st.requests : getBizRequests().length + 9;   // sample total
    document.getElementById("aOrders").textContent = st ? st.orders : getOrders().length;
  }

  async function load() {
    try {                                 // try the real backend first
      const loaded = {};
      for (const sec of Object.keys(tableIds)) {
        const res = await fetch("/api/admin/" + sec);
        if (!res.ok) throw new Error("no server data");
        loaded[sec] = (await res.json()).rows;
      }
      const stRes = await fetch("/api/admin/stats");
      if (!stRes.ok) throw new Error("no stats");
      data = loaded; useServer = true; setStats(await stRes.json());
    } catch (e) {                         // no Flask: demonstration data
      data = getAdminData(); useServer = false; setStats(null);
    }
    let note = document.getElementById("adminNote");
    if (!note) { note = document.createElement("div"); note.id = "adminNote"; dash.prepend(note); }
    note.innerHTML = useServer ? "" : '<div class="alert alert-warning">Demonstration data. Start Flask and open the site from http://127.0.0.1:5000 to see real MySQL data.</div>';
    render();
  }

  function render() {
    Object.entries(tableIds).forEach(([sec, id]) => {
      const rows = data[sec] || [], c = cols(sec);
      document.getElementById(id).innerHTML = rows.length === 0 ? '<p class="text-secondary-mn mb-0">No records found.</p>' :
        `<div class="table-responsive"><table class="table mn-table mb-0"><thead><tr>${c.map(x => `<th>${x}</th>`).join("")}<th>Status</th><th>Actions</th></tr></thead><tbody>` +
        rows.map((r, i) => `<tr>${c.map(x => `<td>${esc(r[x])}</td>`).join("")}
          <td><span class="mn-status ${r.status === "Active" ? "accepted" : "closed"}">${esc(r.status)}</span></td>
          <td class="text-nowrap"><button class="btn btn-outline-navy btn-sm aact" data-s="${sec}" data-i="${i}" data-a="view">View</button>
          <button class="btn btn-outline-navy btn-sm aact" data-s="${sec}" data-i="${i}" data-a="edit">Edit</button>
          <button class="btn btn-sm aact ${r.status === "Active" ? "btn-outline-navy" : "btn-teal"}" data-s="${sec}" data-i="${i}" data-a="toggle">${r.status === "Active" ? "Deactivate" : "Activate"}</button></td></tr>`).join("") + "</tbody></table></div>";
    });
  }

  document.addEventListener("click", e => {
    const b = e.target.closest(".aact"); if (!b) return;
    const sec = b.dataset.s, i = Number(b.dataset.i), r = data[sec][i];
    current = { sec, i };
    if (b.dataset.a === "view") {
      document.getElementById("adminModalTitle").textContent = "View record";
      document.getElementById("adminModalBody").innerHTML = cols(sec).concat("status").map(x => `<p><strong>${x}:</strong> ${esc(r[x])}</p>`).join("");
      document.getElementById("adminSave").classList.add("d-none");
      detail.show();
    } else if (b.dataset.a === "edit") {
      document.getElementById("adminModalTitle").textContent = "Edit record";
      document.getElementById("adminModalBody").innerHTML = editable(sec).map(x => `<div class="mb-3"><label class="form-label fw-semibold text-capitalize">${x}</label><input class="form-control edit-in" data-k="${x}" value="${esc(r[x])}"></div>`).join("") + '<div id="editErr"></div>';
      document.getElementById("adminSave").classList.remove("d-none");
      detail.show();
    } else {
      document.getElementById("adminConfirmText").textContent = `${r.status === "Active" ? "Deactivate" : "Activate"} this record?`;
      confirmModal.show();
    }
  });

  document.getElementById("adminSave").addEventListener("click", async () => {
    const ins = [...document.querySelectorAll(".edit-in")];
    const err = document.getElementById("editErr");
    if (ins.some(x => x.value.trim() === "")) { err.innerHTML = '<div class="alert alert-danger">All fields are required.</div>'; return; }
    const row = data[current.sec][current.i];
    if (useServer) {
      const values = {}; ins.forEach(x => values[x.dataset.k] = x.value.trim());
      const result = await post("/api/admin/update", { type: current.sec, id: row.id, data: values });
      if (!result.ok) { err.innerHTML = `<div class="alert alert-danger">${esc(result.message)}</div>`; return; }
      detail.hide(); load();
    } else {
      ins.forEach(x => row[x.dataset.k] = x.value.trim());
      sessionStorage.setItem("mnAdmin", JSON.stringify(data)); detail.hide(); render();
    }
  });

  document.getElementById("adminConfirmYes").addEventListener("click", async () => {
    const row = data[current.sec][current.i];
    if (useServer) {
      const result = await post("/api/admin/status", { type: current.sec, id: row.id });
      confirmModal.hide();
      if (!result.ok) { alert(result.message); return; }
      load();
    } else {
      row.status = row.status === "Active" ? "Inactive" : "Active";
      sessionStorage.setItem("mnAdmin", JSON.stringify(data)); confirmModal.hide(); render();
    }
  });

  // Sidebar links use #hash to switch sections (one page, simple)
  function show() {
    const id = (location.hash || "#dashboard").slice(1);
    document.querySelectorAll(".admin-section").forEach(s => s.classList.toggle("d-none", s.id !== id));
    document.querySelectorAll(".mn-side-link").forEach(a => a.classList.toggle("active", a.getAttribute("href").endsWith("#" + id)));
    const oc = document.getElementById("mobileMenu"); const inst = bootstrap.Offcanvas.getInstance(oc); if (inst) inst.hide();
  }
  window.addEventListener("hashchange", show);
  load(); show(); initPasswordForm("adminPwForm");
}
document.addEventListener("DOMContentLoaded", () => { initCustomerSettings(); initAdmin(); });


/* ===== Page: My Requests (customer) =====
   DEMONSTRATION ONLY: Flask + MySQL will store the customer's requests later. */
function getMyRequests() {
  let r = JSON.parse(sessionStorage.getItem("mnMyRequests") || "null");
  if (!r) {
    r = [
      { id: "REQ-1001", category: "Tailoring", description: "Formal blue cotton shirt, size M, long sleeves.", requirements: { "Product Type": "Shirt", "Fabric Preference": "Cotton", "Colour": "Blue", "Size": "M" }, date: addDays(-5), status: "Quotations Received", sentTo: ["Sample Tailor Studio", "Sample Formal Wear"] },
      { id: "REQ-1002", category: "Woodworking", description: "Teak table 120 x 60 cm with polished finish.", requirements: { "Product Type": "Table", "Material Preference": "Teak", "Dimensions": "120 x 60 cm" }, date: addDays(-10), status: "Order Created", sentTo: ["Sample Wood Crafts"] },
      { id: "REQ-1003", category: "Tailoring", description: "Two school uniforms, white shirt and navy skirt.", requirements: { "Product Type": "Uniform", "Colour": "White / Navy" }, date: addDays(-1), status: "Confirmed" }
    ];
    sessionStorage.setItem("mnMyRequests", JSON.stringify(r));
  }
  return r;
}
const saveMyRequests = r => sessionStorage.setItem("mnMyRequests", JSON.stringify(r));
const myReqClass = s => ({ "Confirmed": "pending", "Sent to Businesses": "progress", "Quotations Received": "accepted", "Order Created": "done" }[s] || "pending");

async function initMyRequests() {
  const list = document.getElementById("myRequestList");
  if (!list) return;
  let reqs = null;
  try {                                                 // real data first
    const res = await fetch("/api/requests");
    if (res.ok) reqs = (await res.json()).requests;
  } catch (e) { /* no server */ }
  if (!reqs) reqs = getMyRequests();                    // demonstration data
  const detail = new bootstrap.Modal(document.getElementById("myReqModal"));
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  if (reqs.length === 0) {                              // empty state
    list.innerHTML = '<div class="mn-card mn-empty"><i class="bi bi-journal-x"></i><p class="mt-2">You have not made any requests yet.</p><a href="custom-request.html" class="btn btn-teal">Create a Custom Request</a></div>';
    return;
  }
  const tags = r => Object.entries(r.requirements).map(([k, v]) => `<span class="mn-tag">${esc(k)}: ${esc(v)}</span>`).join("");
  list.innerHTML = reqs.map((r, i) => `
    <div class="mn-card mb-3">
      <div class="d-flex flex-wrap justify-content-between gap-2 mb-1"><h2 class="h6 mb-0">${esc(r.id)} <span class="mn-tag">${esc(r.category)}</span></h2><span class="mn-status ${myReqClass(r.status)}">${esc(r.status)}</span></div>
      <p class="mb-2">${esc(r.description)}</p>
      <div class="mb-2">${tags(r)}</div>
      <div class="small text-secondary-mn mb-3">Created on ${fmtDate(r.date)}</div>
      <div class="d-flex flex-wrap gap-2">
        <button class="btn btn-outline-navy btn-sm mr-act" data-a="view" data-i="${i}">View Details</button>
        ${r.status === "Confirmed" ? `<button class="btn btn-teal btn-sm mr-act" data-a="match" data-i="${i}">Find Matching Businesses</button>` : ""}
        ${r.status === "Sent to Businesses" || r.status === "Quotations Received" ? '<a class="btn btn-teal btn-sm" href="quotations.html">View Quotations</a>' : ""}
        ${r.status === "Order Created" ? '<a class="btn btn-teal btn-sm" href="orders.html">View Order</a>' : ""}
      </div></div>`).join("");
  list.addEventListener("click", e => {
    const b = e.target.closest(".mr-act"); if (!b) return;
    const r = reqs[Number(b.dataset.i)];
    if (b.dataset.a === "match") {
      sessionStorage.setItem("mnRequest", JSON.stringify({ id: r.id, dbId: r.dbId, category: r.category, description: r.description, requirements: r.requirements }));
      window.location.href = "matched-businesses.html"; return;
    }
    document.getElementById("myReqTitle").textContent = r.id;
    document.getElementById("myReqBody").innerHTML = `<p><strong>Category:</strong> ${esc(r.category)}</p><p><strong>Description:</strong> ${esc(r.description)}</p>
      <p><strong>Requirements:</strong><br>${tags(r)}</p>
      <p><strong>Status:</strong> ${esc(r.status)}</p><p class="mb-0"><strong>Sent to:</strong> ${r.sentTo && r.sentTo.length ? esc(r.sentTo.join(", ")) : "Not sent yet"}</p>`;
    detail.show();
  });
}
document.addEventListener("DOMContentLoaded", initMyRequests);


/* Login page: role selector changes the register links */
document.addEventListener("DOMContentLoaded", () => {
  const text = document.getElementById("regText");
  if (!text) return;
  const links = {
    customer: 'New here? <a class="mn-link" href="customer-register.html">Register as Customer</a>',
    business: 'New here? <a class="mn-link" href="business-register.html">Register your Business</a>'
  };
  document.querySelectorAll('input[name="role"]').forEach(r => r.addEventListener("change", () => { text.innerHTML = links[r.value]; }));
  text.innerHTML = links.customer;
});


/* ===== Page guard: when Flask is running, only the right logged-in role may open a dashboard page.
   If Flask is not running (e.g. Live Server), this does nothing and the demonstration mode keeps working. ===== */
const pageRoles = {
  customer: ["customer-dashboard", "custom-request", "my-requests", "matched-businesses", "quotations", "orders", "settings"],
  business: ["business-dashboard", "incoming-requests", "business-quotation", "business-orders", "business-profile"],
  admin: ["admin-dashboard"]
};
async function guardPage() {
  const page = location.pathname.split("/").pop().replace(".html", "");
  const needed = Object.keys(pageRoles).find(r => pageRoles[r].includes(page));
  if (!needed) return;                                   // public page
  try {
    const res = await fetch("/api/me");
    const loginPage = needed === "admin" ? "admin-login.html" : "login.html";
    if (res.status === 401) { window.location.href = loginPage; return; }
    if (!res.ok) return;                                 // no Flask here: demonstration mode
    const me = await res.json();
    if (me.role !== needed && !(page === "settings" && me.role === "business")) { window.location.href = loginPage; return; }
    const nameEl = document.getElementById("customerName");
    if (nameEl && me.role === "customer") nameEl.textContent = me.name;   // real name from MySQL
    fillUserBar(me.name, me.image);
  } catch (e) { /* no server: demonstration mode */ }
}
document.addEventListener("DOMContentLoaded", guardPage);


/* ===== Dashboard header: user name and avatar ===== */
function fillUserBar(name, image) {
  const nameEl = document.getElementById("userName");
  if (!nameEl) return;
  if (!name) {
    const page = location.pathname.split("/").pop().replace(".html", "");
    if (pageRoles.business.includes(page)) name = getBizProfile().ownerName;
    else if (pageRoles.admin.includes(page)) name = "Administrator";
    else name = getCustomerProfile().fullName;
  }
  const initial = String(name).trim().charAt(0).toUpperCase() || "U";
  nameEl.textContent = name;
  ["userAvatar", "profileAvatar"].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.dataset.initial = initial; el.textContent = initial; }
  });
  const pn = document.getElementById("profileName");
  if (pn) pn.textContent = name;
  setAvatarImage(image || "");
}
document.addEventListener("DOMContentLoaded", () => fillUserBar());

/* ===== Profile and Settings: left menu switches between tabs ===== */
function initSettingsTabs() {
  const links = document.querySelectorAll(".mn-tab-link[data-tab]");
  if (!links.length) return;
  const show = () => {
    const id = (location.hash || "#profile").slice(1);
    const tab = ["profile", "password", "photo"].includes(id) ? id : "profile";
    document.querySelectorAll(".mn-tab-pane").forEach(p => p.classList.toggle("d-none", p.id !== "tab-" + tab));
    links.forEach(l => l.classList.toggle("active", l.dataset.tab === tab));
  };
  window.addEventListener("hashchange", show);
  show();
}
document.addEventListener("DOMContentLoaded", initSettingsTabs);

/* ===== Login: "Remember Me" keeps only the email on this device ===== */
document.addEventListener("DOMContentLoaded", () => {
  const box = document.getElementById("remember"), email = document.getElementById("email");
  if (!box || !email) return;
  try {
    const saved = localStorage.getItem("mnRememberEmail");
    if (saved) { email.value = saved; box.checked = true; }
    const sync = () => {
      if (box.checked && email.value.trim()) localStorage.setItem("mnRememberEmail", email.value.trim());
      else localStorage.removeItem("mnRememberEmail");
    };
    box.addEventListener("change", sync);
    email.addEventListener("change", sync);
    document.querySelector("form[data-auth]").addEventListener("submit", sync);
  } catch (e) { /* storage not available */ }
});


/* ===== Profile photo upload (requires the matching Flask endpoint) ===== */
function setAvatarImage(url) {
  ["userAvatar", "profileAvatar"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (url) {
      el.style.backgroundImage = `url("${url}")`;
      el.classList.add("has-photo");
      el.textContent = "";
    } else {
      el.style.backgroundImage = "";
      el.classList.remove("has-photo");
      el.textContent = el.dataset.initial || "U";
    }
  });
}

function initAvatarUpload() {
  const input = document.getElementById("avatarFile");
  const btn = document.getElementById("avatarBtn");
  const removeBtn = document.getElementById("avatarRemove");
  const msg = document.getElementById("avatarMsg");
  if (!input || !btn || !msg) return;
  const say = (type, message) => {
    msg.className = "small mt-1 text-" + type;
    msg.textContent = message;
  };
  const unavailable = "Photo upload needs the Flask profile-image endpoint. See BACKEND_PATCH_GUIDE.txt.";
  btn.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      say("danger", "Choose a PNG, JPG or WEBP image."); input.value = ""; return;
    }
    if (file.size > 2 * 1024 * 1024) {
      say("danger", "The image must be smaller than 2 MB."); input.value = ""; return;
    }
    const form = new FormData();
    form.append("image", file);
    try {
      const response = await fetch("/api/profile/image", {method:"POST", body:form});
      const data = await response.json();
      if (response.ok && data.success) {
        setAvatarImage(data.url);
        say("success", "Photo updated.");
      } else {
        say("danger", data.message || unavailable);
      }
    } catch (error) {
      say("danger", unavailable);
    }
    input.value = "";
  });
  if (removeBtn) removeBtn.addEventListener("click", async () => {
    try {
      const response = await fetch("/api/profile/image", {method:"DELETE"});
      const data = await response.json();
      if (response.ok && data.success) {
        setAvatarImage("");
        say("success", "Photo removed.");
      } else say("danger", data.message || unavailable);
    } catch (error) { say("danger", unavailable); }
  });
}
document.addEventListener("DOMContentLoaded", initAvatarUpload);


// Arrow buttons for the featured businesses slider
document.addEventListener("DOMContentLoaded", () => {
  const row = document.getElementById("featuredBusinesses");
  if (!row) return;
  const bar = document.createElement("div");
  bar.className = "mn-slide-btns";
  bar.innerHTML = '<button type="button" data-d="-1" aria-label="Previous">&#8249;</button>' +
                  '<button type="button" data-d="1" aria-label="Next">&#8250;</button>';
  row.after(bar);
  bar.addEventListener("click", e => {
    const button = e.target.closest("button");
    if (button) row.scrollBy({ left: button.dataset.d * row.clientWidth });
  });
});


// Homepage interaction: idea starter and business search
document.addEventListener("DOMContentLoaded", () => {
  const $ = id => document.getElementById(id);
  const idea = $("ideaForm");
  if (idea) {
    idea.addEventListener("click", e => {
      const chip = e.target.closest("[data-text]");
      if (!chip) return;
      $("ideaCat").value = chip.dataset.cat;
      $("ideaText").value = chip.dataset.text;
    });
    idea.addEventListener("submit", e => {
      e.preventDefault();
      sessionStorage.setItem("mnIdea", JSON.stringify({ category: $("ideaCat").value, text: $("ideaText").value.trim() }));
      location.href = "pages/custom-request.html";
    });
  }

  // Fill the request form with the idea typed on the homepage (kept until it is submitted)
  const request = $("requestForm"), saved = JSON.parse(sessionStorage.getItem("mnIdea") || "null");
  if (request && saved) {
    $("category").value = saved.category;
    $("description").value = saved.text;
    request.addEventListener("submit", () => sessionStorage.removeItem("mnIdea"));
  }

  const box = $("featuredBusinesses");
  if (!box) return;
  let category = "";
  const filter = () => {
    const words = $("bizSearch").value.trim().toLowerCase();
    let cards = 0, shown = 0;
    box.querySelectorAll(".mn-featured-card").forEach(card => {
      const match = card.textContent.toLowerCase().includes(words) &&
        (!category || card.querySelector(".mn-business-category").textContent === category);
      card.parentElement.classList.toggle("d-none", !match);
      cards++; if (match) shown++;
    });
    $("bizNone").classList.toggle("d-none", !cards || shown > 0);
  };
  $("bizSearch").addEventListener("input", filter);
  $("bizFilter").addEventListener("click", e => {
    const button = e.target.closest("button");
    if (!button) return;
    category = button.dataset.f;
    $("bizFilter").querySelectorAll("button").forEach(b => b.classList.toggle("active", b === button));
    filter();
  });
  new MutationObserver(filter).observe(box, { childList: true });
});
