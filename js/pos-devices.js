/* PINNAPAY CRM - POS DEVICES MODULE */

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_pos_devices_v1";
  const MERCHANTS_KEY = "pinnapay_merchants_v1";
  let currentAllocations = [];
  const $ = id => document.getElementById(id);

  const DEVICE_IMAGES = {
    "Clover Flex": "../../assets/Clover-Flex.png",
    "Clover Duo Station": "../../assets/Clover-Duostation.png",
    "Clover Solo Station": "../../assets/Clover-Solostation.png",
    "Clover Mini": "../../assets/Clover-Mini.png",
    "Clover Pocket": "../../assets/Clover-Flexpocket.png",
    "Clover Kiosk": "../../assets/Clover-Kiosk.png"
  };

  const sampleDevices = [
    {
      id: "d001",
      name: "Clover Flex",
      type: "Handheld POS",
      model: "Flex",
      description: "Portable payment terminal designed for counter, table-side and on-the-go transactions.",
      status: "Active",
      created: "2026-11-25"
    },
    {
      id: "d002",
      name: "Clover Duo Station",
      type: "Countertop POS",
      model: "Duo",
      description: "Dual-screen point-of-sale system designed for merchant and customer interaction.",
      status: "Active",
      created: "2026-11-25"
    },
    {
      id: "d003",
      name: "Clover Solo Station",
      type: "Countertop POS",
      model: "Solo",
      description: "Countertop POS solution for managing sales and accepting payments.",
      status: "Active",
      created: "2026-11-25"
    },
    {
      id: "d004",
      name: "Clover Mini",
      type: "Countertop POS",
      model: "Mini",
      description: "Compact POS terminal for payment acceptance and business operations.",
      status: "Active",
      created: "2026-11-25"
    },
    {
      id: "d005",
      name: "Clover Pocket",
      type: "Mobile POS",
      model: "Pocket",
      description: "Compact mobile payment device for merchants who need portability.",
      status: "Active",
      created: "2026-11-25"
    },
    {
      id: "d006",
      name: "Clover Kiosk",
      type: "Self-Service Kiosk",
      model: "Kiosk",
      description: "Self-service ordering and payment station for customer-facing businesses.",
      status: "Active",
      created: "2026-11-25"
    }
  ];

  let devices = loadDevices();
  let editingDeviceId = null;
  let selectedImageData = "";
  let removeImageRequested = false;
  let toastTimer;

  function loadDevices() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved !== null) {
        return JSON.parse(saved);
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleDevices));
      return sampleDevices;
    } catch (error) {
      console.error("Device loading error:", error);
      return sampleDevices;
    }
  }

  function saveDevices() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(devices));
  }

  function loadMerchants() {
    try {
      return JSON.parse(localStorage.getItem(MERCHANTS_KEY)) || [];
    } catch {
      return [];
    }
  }

  function merchantName(id) {
    const merchant = loadMerchants().find(item => item.id === id);
    return merchant ? merchant.business : "Unknown merchant";
  }

  function renderAllocationEditor() {
    const select = $("allocationMerchantSelect");
    const list = $("deviceAllocationsList");

    if (!select || !list) return;

    const merchants = loadMerchants();

    select.innerHTML =
      '<option value="">Select merchant</option>' +
      merchants.map(m =>
        `<option value="${escapeHTML(m.id)}">${escapeHTML(m.business || "Unnamed merchant")}</option>`
      ).join("");

    list.innerHTML = currentAllocations.length
      ? currentAllocations.map(a => `
        <div class="device-allocation-row">
          <span>
            <strong>${escapeHTML(merchantName(a.merchantId))}</strong>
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
    if (device.imageRemoved) return "";
    return device.imageData || DEVICE_IMAGES[device.name] || "";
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
                            src="${image}"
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
                <small>${escapeHTML(device.id)}</small>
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
                    `${escapeHTML(merchantName(a.merchantId))} (${a.quantity})`
                  ).join("<br>")
                : '<span class="allocation-unassigned">Unassigned</span>'
            }
          </td>

          <td>
            <span class="device-status device-status-${escapeHTML(device.status.toLowerCase())}">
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
    selectedImageData = device?.imageData || "";
    removeImageRequested = false;
    currentAllocations = (device?.allocations || []).map(a => ({ ...a }));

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

    const existingImage = device ? getDeviceImage(device) : "";

    updateImagePreview(existingImage || selectedImageData);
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

  function saveDevice(event) {
    event.preventDefault();

    const formData = new FormData($("deviceForm"));
    const data = Object.fromEntries(formData.entries());

    const duplicate = devices.find(device =>
      device.name.trim().toLowerCase() ===
        data.name.trim().toLowerCase() &&
      device.id !== editingDeviceId
    );

    if (duplicate) {
      notify("This device already exists in the catalogue.");
      return;
    }

    const file = $("deviceImage").files[0];

    const saveRecord = (imageData, removeImage = false) => {
      if (editingDeviceId) {
        devices = devices.map(device =>
          device.id === editingDeviceId
            ? {
                ...device,
                ...data,
                allocations: currentAllocations.map(a => ({ ...a })),
                imageData: removeImage
                  ? ""
                  : imageData === null
                    ? device.imageData || ""
                    : imageData,
                imageRemoved: removeImage
                  ? true
                  : imageData !== null
                    ? false
                    : !!device.imageRemoved,
                updated: new Date().toISOString()
              }
            : device
        );

        notify("Device updated successfully.");
      } else {
        devices.unshift({
          id: "d" + Date.now(),
          ...data,
          allocations: currentAllocations.map(a => ({ ...a })),
          imageData: imageData || "",
          imageRemoved: false,
          created: new Date().toISOString().slice(0, 10),
          notes: []
        });

        notify("Device added successfully.");
      }

      try {
        saveDevices();
        render();
        closeModal();
      } catch (error) {
        console.error(error);
        notify("Storage limit reached. Try a smaller image.");
      }
    };

    if (file) {
      if (!file.type.startsWith("image/")) {
        notify("Please select a valid image.");
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        notify("Please upload an image smaller than 2MB.");
        return;
      }

      const reader = new FileReader();

      reader.onload = () => {
        selectedImageData = reader.result;
        removeImageRequested = false;
        saveRecord(selectedImageData);
      };

      reader.onerror = () => notify("Unable to read image.");

      reader.readAsDataURL(file);
    } else {
      saveRecord(
        editingDeviceId ? null : "",
        editingDeviceId && removeImageRequested
      );
    }
  }

  function handleTableActions(event) {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const device = devices.find(item => item.id === editButton.dataset.edit);
      if (device) openModal(device);
    }

    if (deleteButton) {
      const device = devices.find(item => item.id === deleteButton.dataset.delete);

      if (device && confirm(`Delete ${device.name} from the device catalogue?`)) {
        devices = devices.filter(item => item.id !== device.id);
        saveDevices();
        render();
        notify("Device deleted successfully.");
      }
    }
  }

  function init() {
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

    const editId = new URLSearchParams(window.location.search).get("edit");

    if (editId) {
      const device = devices.find(item => item.id === editId);
      if (device) openModal(device);

      window.history.replaceState({}, "", "pos-devices.html");
    }

    const logoutButton = $("logoutButton");

    if (logoutButton) {
      logoutButton.addEventListener("click", () => {
        localStorage.removeItem("pinnapay_demo_session");
        window.location.href = "../login.html";
      });
    }

    render();
  }

  document.addEventListener("DOMContentLoaded", init);

})();