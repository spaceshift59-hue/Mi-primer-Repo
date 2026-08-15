const DB_NAME = 'app_diario';
const DB_VERSION = 1;
const STORE_NAME = 'entries';

let dbPromise;

function initDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('IndexedDB no está disponible en este navegador.'));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;
            const store = db.objectStoreNames.contains(STORE_NAME)
                ? request.transaction.objectStore(STORE_NAME)
                : db.createObjectStore(STORE_NAME, { keyPath: 'id' });

            if (!store.indexNames.contains('syncStatus')) {
                store.createIndex('syncStatus', 'syncStatus', { unique: false });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('No se pudo abrir IndexedDB.'));
        request.onblocked = () => reject(new Error('IndexedDB está bloqueada por otra pestaña.'));
    });

    return dbPromise;
}

async function runTransaction(mode, operation) {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);
        let result;

        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error('Error al acceder a IndexedDB.'));
        transaction.onabort = () => reject(transaction.error || new Error('La operación en IndexedDB fue cancelada.'));

        try {
            const request = operation(store);
            request.onsuccess = () => { result = request.result; };
            request.onerror = () => reject(request.error || new Error('No se pudo completar la operación en IndexedDB.'));
        } catch (error) {
            reject(error);
        }
    });
}

function saveEntry(entry) {
    return runTransaction('readwrite', (store) => store.add(entry));
}

function getAllEntries() {
    return runTransaction('readonly', (store) => store.getAll());
}

function updateEntry(entry) {
    return runTransaction('readwrite', (store) => store.put(entry));
}

function getPendingEntries() {
    return runTransaction('readonly', (store) => store.index('syncStatus').getAll('pending'));
}

function createEntryId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let syncInProgress = false;
let updateSyncUi = () => {};
let showFormStatus = () => {};

async function syncPendingEntries() {
    if (!navigator.onLine || syncInProgress) return;

    syncInProgress = true;
    try {
        const pendingEntries = await getPendingEntries();
        if (pendingEntries.length) {
            updateSyncUi(`☁ Sincronizando ${pendingEntries.length} registro${pendingEntries.length === 1 ? '' : 's'}…`, 'pending');
        }

        for (const entry of pendingEntries) {
            try {
                const response = await fetch('/api/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(entry)
                });

                if (!response.ok) {
                    throw new Error(`El servidor respondió con HTTP ${response.status}.`);
                }

                entry.syncStatus = 'synced';
                delete entry.syncError;
                await updateEntry(entry);
            } catch (error) {
                entry.syncStatus = 'pending';
                entry.syncError = error instanceof Error ? error.message : 'Error de sincronización desconocido.';
                await updateEntry(entry);
            }
        }

        const remaining = await getPendingEntries();
        if (remaining.length) {
            updateSyncUi(`☁ Pendiente de sincronización (${remaining.length})`, 'pending');
        } else if (pendingEntries.length) {
            updateSyncUi('✓ Sincronizado', 'synced');
        } else {
            updateSyncUi('', '');
        }
    } catch (error) {
        console.error('No se pudieron sincronizar los registros locales.', error);
        updateSyncUi('☁ Pendiente de sincronización', 'error');
    } finally {
        syncInProgress = false;
    }
}

function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch((error) => {
            console.error('No se pudo registrar el Service Worker.', error);
        });
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('diarioForm');
    const stressInput = document.getElementById('estres');
    const stressValue = document.getElementById('valEstres');
    const foodInput = document.getElementById('comida');
    const foodError = document.getElementById('comidaError');
    const statusMessage = document.getElementById('formStatus');
    const saveButton = document.getElementById('saveButton');
    const connectionStatus = document.getElementById('connectionStatus');
    const syncStatus = document.getElementById('syncStatus');

    let isSaving = false;

    function updateStressValue() {
        const value = Number(stressInput.value);
        const minimum = Number(stressInput.min);
        const maximum = Number(stressInput.max);
        const progress = ((value - minimum) / (maximum - minimum)) * 100;
        const intensity = value <= 3 ? 'low' : value <= 6 ? 'medium' : 'high';
        const color = intensity === 'low' ? '#38a879' : intensity === 'medium' ? '#e69b35' : '#e25f62';

        stressValue.textContent = `${value} / ${maximum}`;
        stressInput.style.setProperty('--range-progress', `${progress}%`);
        stressInput.style.setProperty('--range-color', color);
        stressInput.dataset.intensity = intensity;
    }

    function showStatus(message, type) {
        statusMessage.textContent = message;
        statusMessage.className = `form-status is-${type}`;
        statusMessage.hidden = false;
    }

    function updateConnectionStatus() {
        const online = navigator.onLine;
        connectionStatus.textContent = online ? '● En línea' : '● Sin conexión';
        connectionStatus.className = `connection-status is-${online ? 'online' : 'offline'}`;
    }

    updateSyncUi = (message, type) => {
        syncStatus.textContent = message;
        syncStatus.className = `sync-status${type ? ` is-${type}` : ''}`;
        syncStatus.hidden = !message;
    };
    showFormStatus = showStatus;

    function clearFoodError() {
        foodInput.removeAttribute('aria-invalid');
        foodError.textContent = '';
        foodError.hidden = true;
    }

    function validateFood() {
        if (foodInput.value.trim()) {
            clearFoodError();
            return true;
        }

        foodInput.setAttribute('aria-invalid', 'true');
        foodError.textContent = 'Escribe qué estás comiendo antes de guardar.';
        foodError.hidden = false;
        return false;
    }

    stressInput.addEventListener('input', updateStressValue);
    foodInput.addEventListener('input', validateFood);
    updateStressValue();

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (isSaving) return;
        if (!validateFood()) {
            foodInput.focus();
            return;
        }

        const formData = {
            id: createEntryId(),
            createdAt: new Date().toISOString(),
            estres: stressInput.value,
            comida: foodInput.value.trim(),
            emocion: document.getElementById('emocion').value,
            ideas: document.getElementById('ideas').value,
            syncStatus: 'pending'
        };

        isSaving = true;
        saveButton.disabled = true;
        saveButton.textContent = 'Guardando...';
        showStatus('Guardando en este dispositivo...', 'saving');

        try {
            await saveEntry(formData);
            showStatus('✓ Guardado en este dispositivo', 'success');
            form.reset();
            updateStressValue();
            clearFoodError();

            if (navigator.onLine) {
                await syncPendingEntries();
                const pending = await getPendingEntries();
                if (pending.some((entry) => entry.id === formData.id)) {
                    showStatus('Guardado en este dispositivo. Pendiente de sincronización.', 'success');
                } else {
                    showStatus('✓ Sincronizado', 'success');
                }
            } else {
                updateSyncUi('☁ Pendiente de sincronización (1 o más)', 'pending');
                showStatus('Guardado en este dispositivo. Pendiente de sincronización.', 'success');
            }
        } catch (error) {
            showStatus('No se pudo guardar en este dispositivo. El formulario se conserva para reintentar.', 'error');
            console.error(error);
        } finally {
            isSaving = false;
            saveButton.disabled = false;
            saveButton.textContent = 'Guardar registro';
        }
    });

    window.addEventListener('online', () => {
        updateConnectionStatus();
        syncPendingEntries();
    });
    window.addEventListener('offline', updateConnectionStatus);

    updateConnectionStatus();
    registerServiceWorker();

    try {
        await initDB();
        const entries = await getAllEntries();
        const pendingEntries = entries.filter((entry) => entry.syncStatus === 'pending');
        if (pendingEntries.length) {
            updateSyncUi(`☁ Pendiente de sincronización (${pendingEntries.length})`, 'pending');
        }
        await syncPendingEntries();
    } catch (error) {
        console.error('IndexedDB no está disponible.', error);
        showFormStatus('No se pudo iniciar el almacenamiento local. No guardes este registro hasta resolverlo.', 'error');
    }
});
