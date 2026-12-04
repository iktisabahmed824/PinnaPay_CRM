/* PINNAPAY CRM - POS DEVICES MODULE (data from the backend) */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  let currentAllocations = [];
  const $ = id => document.getElementById(id);

  // Fallback pictures for the catalog models that have no uploaded photo
  const DEVICE_IMAGES = {
    "Clover Flex": "../../assets/Clover-Flex.png",
    "Clover Duo Station": "../../assets/Clover-Duostation.png",
    "Clover Solo Station": "../../assets/Clover-Solostation.png",
    "Clover Mini": "../../assets/Clover-Mini.png",
    "Clover Pocket": "../../assets/Clover-Flexpocket.png",
    "Clover Kiosk": "../../assets/Clover-Kiosk.png"
  };

  let devices = [];
  let merchants = [];
  let editingDeviceId = null;
  let selectedImageData = "";
  let removeImageRequested = false;
  let toastTimer;

  async function loadDevices() {
    const res = await api.get("/devices");
    return res.data;
  }

  // Merchants this user can see (for the allocation dropdown)
  async function loadMerchants() {
    try {
      const all = [];
      let page = 1;
      for (;;) {
        const res = await api.get("/merchants", { page, pageSize: 200 });
        all.push(...res.data);
        if (all.length >= res.total || res.data.length === 0) break;
        page += 1;
      }
      return all;
    } catch {
      return [];
    }
  }

  async function reload() {
    try {
      devices = await loadDevices();
    } catch (error) {
      notify(api.errorMessage(error));
    }
    render();
  }

  function merchantName(id, fallback) {
    const merchant = merchants.find(item => item.id === id);
    return merchant ? merchant.business : (fallback || "Unknown merchant");
  }

  function renderAllocationEditor() {
    const select = $("allocationMerchantSelect");
    const list = $("deviceAllocationsList");

    if (!select || !list) return;

    select.innerHTML =
      '<option value="">Select merchant</option>' +
      merchants.map(m =>
        `<option value="${escapeHTML(m.id)}">${escapeHTML(m.business || "Unnamed merchant")}</option>`
      ).join("");

    list.innerHTML = currentAllocations.length
      ? currentAllocations.map(a => `
        <div class="device-allocation-row">
          <span>
            <strong>${escapeHTML(merchantName(a.merchantId, a.merchant))}</strong>
            <small>${a.quantity} unit${a.quantity === 1 ? "" : "s"}</small>
          </span>
          <button type="button" data-remove-allocation="${escapeHTML(a.merchantId)}">Remove</button>
        </div>
      `).join("")
      : '<p class="allocation-empty">No merchant allocations yet.</p>';
  }

  function addAllocation() {
    const merchantId = $("allocationMerchantSelect").value;
    const quantity = parseInt($("allocationQuantity").value, 10);

    if (!merchantId) {
      notify("Please select a merchant.");
      return;
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      notify("Quantity must be at least 1.");
      return;
    }

    const existing = currentAllocations.find(a => a.merchantId === merchantId);

    if (existing) {
      existing.quantity += quantity;
    } else {
      currentAllocations.push({ merchantId, quantity });
    }

    $("allocationMerchantSelect").value = "";
    $("allocationQuantity").value = 1;

    renderAllocationEditor();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function getDeviceImage(device) {
    return device.imageUrl ? api.assetUrl(device.imageUrl) : (DEVICE_IMAGES[device.name] || "");
  }

  function notify(message) {
    const toast = $("deviceToast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function updateImagePreview(image) {
    const preview = $("deviceImagePreview");
    const previewImg = $("devicePreviewImg");

    if (!preview || !previewImg) return;

    if (image) {
      previewImg.src = image;
      preview.hidden = false;
    } else {
      previewImg.src = "";
      preview.hidden = true;
    }
  }

  function render() {
    const query = $("deviceSearch").value.trim().toLowerCase();
    const status = $("deviceStatusFilter").value;

    const filtered = devices.filter(device => {
      const searchable = [
        device.name,
        device.type,
        device.model,
        device.description
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!status || device.status === status)
      );
    });

    $("totalDevices").textContent = devices.length;

    $("activeDevices").textContent =
      devices.filter(d => d.status === "Active").length;

    $("inactiveDevices").textContent =
      devices.filter(d => d.status === "Inactive").length;

    $("deviceResultCount").textContent = `${filtered.length} devices`;

    $("deviceFooterCount").textContent =
      `Showing ${filtered.length} of ${devices.length} devices`;

    $("deviceEmptyState").hidden = filtered.length !== 0;

    $("devicesTableBody").innerHTML = filtered.map(device => {
      const image = getDeviceImage(device);

      return `
        <tr>
          <td>
            <div class="device-name-cell">
              ${
                image
                  ? `<div class="device-image-wrap">
                       <img class="device-image"
                            src="${escapeHTML(image)}"
                            alt="${escapeHTML(device.name)}">
                     </div>`
                  : `<div class="device-avatar">▣</div>`
              }
              <div>
                <strong>
                  <a class="device-detail-link"
                     href="device-details.html?id=${encodeURIComponent(device.id)}">
                    ${escapeHTML(device.name)}
                  </a>
                </strong>
                <small>${escapeHTML(device.id.slice(0, 8).toUpperCase())}</small>
              </div>
            </div>
          </td>

          <td>
            ${escapeHTML(device.model || "—")}
            <small style="display:block;color:#929baa;margin-top:4px">
              ${escapeHTML(device.type)}
            </small>
          </td>

          <td>${escapeHTML(device.description || "—")}</td>

          <td class="device-allocation-summary">
            ${
              (device.allocations || []).length
                ? (device.allocations || []).map(a =>
                    `${escapeHTML(merchantName(a.merchantId, a.merchant))} (${a.quantity})`
                  ).join("<br>")
                : '<span class="allocation-unassigned">Unassigned</span>'
            }
          </td>

          <td>
            <span class="device-status device-status-${escapeHTML(String(device.status).toLowerCase())}">
              ${escapeHTML(device.status)}
            </span>
          </td>

          <td>${escapeHTML(device.created || "—")}</td>

          <td>
            <div class="device-actions">
              <button class="device-action-btn" data-edit="${escapeHTML(device.id)}">Edit</button>
              <button class="device-action-btn delete" data-delete="${escapeHTML(device.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function openModal(device = null) {
    $("deviceForm").reset();

    editingDeviceId = device ? device.id : null;
    selectedImageData = "";
    removeImageRequested = false;
    currentAllocations = (device?.allocations || []).map(a => ({
      merchantId: a.merchantId,
      merchant: a.merchant,
      quantity: a.quantity
    }));

    $("deviceModalTitle").textContent =
      device ? "Edit Device" : "Add New Device";

    $("deviceSaveButton").textContent =
      device ? "Save Changes" : "Add Device";

    if (device) {
      $("deviceName").value = device.name || "";
      $("deviceType").value = device.type || "";
      $("deviceModel").value = device.model || "";
      $("deviceStatus").value = device.status || "Active";
      $("deviceDescription").value = device.description || "";
    }

    updateImagePreview(device ? getDeviceImage(device) : "");
    renderAllocationEditor();

    $("deviceModalOverlay").hidden = false;
  }

  function closeModal() {
    $("deviceModalOverlay").hidden = true;
    $("deviceForm").reset();

    editingDeviceId = null;
    selectedImageData = "";
    removeImageRequested = false;
    currentAllocations = [];

    updateImagePreview("");
  }

  async function saveDevice(event) {
    event.preventDefault();

    const formData = new FormData($("deviceForm"));
    const data = Object.fromEntries(formData.entries());
    delete data.image; // the file input; the picture is sent as imageData

    const duplicate = devices.find(device =>
      device.name.trim().toLowerCase() === String(data.name || "").trim().toLowerCase() &&
      device.id !== editingDeviceId
    );

    if (duplicate) {
      notify("This device already exists in the catalogue.");
      return;
    }

    const body = {
      name: data.name,
      type: data.type,
      model: data.model,
      status: data.status,
      description: data.description,
      allocations: currentAllocations.map(a => ({ merchantId: a.merchantId, quantity: a.quantity }))
    };
    if (selectedImageData) body.imageData = selectedImageData;
    else if (editingDeviceId && removeImageRequested) body.removeImage = true;

    try {
      if (editingDeviceId) {
        await api.patch(`/devices/${encodeURIComponent(editingDeviceId)}`, body);
        notify("Device updated successfully.");
      } else {
        await api.post("/devices", body);
        notify("Device added successfully.");
      }
      closeModal();
      await reload();
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  async function handleTableActions(event) {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const device = devices.find(item => item.id === editButton.dataset.edit);
      if (device) openModal(device);
    }

    if (deleteButton) {
      const device = devices.find(item => item.id === deleteButton.dataset.delete);

      if (device && confirm(`Delete ${device.name} from the device catalogue?`)) {
        try {
          await api.del(`/devices/${encodeURIComponent(device.id)}`);
          devices = devices.filter(item => item.id !== device.id);
          render();
          notify("Device deleted successfully.");
        } catch (error) {
          notify(api.errorMessage(error));
        }
      }
    }
  }

  async function init() {
    $("addDeviceButton").addEventListener("click", () => openModal());

    $("closeDeviceModal").addEventListener("click", closeModal);
    $("cancelDeviceModal").addEventListener("click", closeModal);

    $("deviceModalOverlay").addEventListener("click", event => {
      if (event.target === $("deviceModalOverlay")) closeModal();
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !$("deviceModalOverlay").hidden) {
        closeModal();
      }
    });

    $("deviceForm").addEventListener("submit", saveDevice);
    $("addAllocationButton").addEventListener("click", addAllocation);

    $("deviceAllocationsList").addEventListener("click", event => {
      const btn = event.target.closest("[data-remove-allocation]");
      if (!btn) return;

      currentAllocations = currentAllocations.filter(
        a => a.merchantId !== btn.dataset.removeAllocation
      );

      renderAllocationEditor();
    });

    $("devicesTableBody").addEventListener("click", handleTableActions);

    $("deviceImage").addEventListener("change", event => {
      const file = event.target.files[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        notify("Please select a valid image.");
        event.target.value = "";
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        notify("Image must be smaller than 2MB.");
        event.target.value = "";
        return;
      }

      const reader = new FileReader();

      reader.onload = () => {
        selectedImageData = reader.result;
        removeImageRequested = false;
        updateImagePreview(selectedImageData);
      };

      reader.onerror = () => notify("Unable to read image.");

      reader.readAsDataURL(file);
    });

    $("removeDeviceImage").addEventListener("click", () => {
      selectedImageData = "";
      removeImageRequested = true;
      $("deviceImage").value = "";
      updateImagePreview("");
    });

    $("deviceSearch").addEventListener("input", render);
    $("deviceStatusFilter").addEventListener("change", render);

    $("clearDeviceFilters").addEventListener("click", () => {
      $("deviceSearch").value = "";
      $("deviceStatusFilter").value = "";
      render();
    });

    const logoutButton = $("logoutButton");
    if (logoutButton) logoutButton.addEventListener("click", () => api.logout());

    render();
    [merchants] = await Promise.all([loadMerchants(), reload()]);
    render();

    const editId = new URLSearchParams(window.location.search).get("edit");
    if (editId) {
      const device = devices.find(item => item.id === editId);
      if (device) openModal(device);
      window.history.replaceState({}, "", "pos-devices.html");
    }
  }

  document.addEventListener("DOMContentLoaded", init);

})();
