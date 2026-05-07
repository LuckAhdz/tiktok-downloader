document.addEventListener('DOMContentLoaded', () => {
  const linksInput = document.getElementById('links-input');
  const linkCounter = document.getElementById('link-counter');
  const btnProcess = document.getElementById('btn-process');
  const btnClear = document.getElementById('btn-clear');
  const loadingSection = document.getElementById('loading-section');
  const resultsSection = document.getElementById('results-section');
  const stickyPanel = document.getElementById('sticky-panel');
  const btnDownloadAll = document.getElementById('btn-download-all');
  const progressText = document.getElementById('progress-text');
  const progressBarFill = document.getElementById('progress-bar');
  
  let validLinks = [];
  let processedVideos = [];
  
  // Regex to detect TikTok links (both full and short ones)
  const tiktokRegex = /https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/gi;

  // Real-time link detection
  linksInput.addEventListener('input', () => {
    const text = linksInput.value;
    const matches = text.match(tiktokRegex) || [];
    // Remove duplicates
    validLinks = [...new Set(matches)];
    
    linkCounter.textContent = `${validLinks.length} link${validLinks.length !== 1 ? 's' : ''} detectado${validLinks.length !== 1 ? 's' : ''}`;
    
    if (validLinks.length > 0) {
      linkCounter.style.color = 'var(--btn-success)';
      linkCounter.style.fontWeight = '700';
    } else {
      linkCounter.style.color = 'var(--text-muted)';
      linkCounter.style.fontWeight = 'normal';
    }
  });

  btnClear.addEventListener('click', () => {
    linksInput.value = '';
    linksInput.dispatchEvent(new Event('input'));
    resultsSection.innerHTML = '';
    stickyPanel.classList.add('hidden');
    processedVideos = [];
  });

  btnProcess.addEventListener('click', async () => {
    if (validLinks.length === 0) {
      showToast('No se detectaron links válidos de TikTok', 'error');
      return;
    }

    // UI Updates
    btnProcess.disabled = true;
    loadingSection.classList.remove('hidden');
    resultsSection.innerHTML = '';
    stickyPanel.classList.add('hidden');
    processedVideos = [];

    const loadingText = loadingSection.querySelector('p');
    const originalLoadingText = loadingText.textContent;
    loadingText.textContent = `Procesando video 1 de ${validLinks.length}...`;

    try {
      const response = await fetch('/api/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: validLinks })
      });

      if (!response.ok) {
        throw new Error('Error al conectar con el servidor');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let processedCount = 0;
      let successCount = 0;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        
        const lines = buffer.split('\n\n');
        buffer = lines.pop(); // Keep incomplete data in buffer

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.substring(6);
            if (dataStr === '[DONE]') {
              continue;
            }
            
            try {
              const item = JSON.parse(dataStr);
              processedCount++;
              
              if (processedCount < validLinks.length) {
                loadingText.textContent = `Procesando video ${processedCount + 1} de ${validLinks.length}...`;
              } else {
                loadingText.textContent = originalLoadingText;
              }
              
              renderSingleResult(item, processedCount - 1);
              
              if (item.success) {
                successCount++;
              }
            } catch (e) {
              console.error('Error parsing SSE data', e);
            }
          }
        }
      }
      
      if (successCount > 0) {
        stickyPanel.classList.remove('hidden');
        updateProgress(0, successCount);
        showToast(`${successCount} video(s) listos para descargar`, 'success');
      }
      
    } catch (error) {
      showToast(error.message, 'error');
      loadingText.textContent = originalLoadingText;
    } finally {
      btnProcess.disabled = false;
      loadingSection.classList.add('hidden');
    }
  });

  function renderSingleResult(item, index) {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.animationDelay = '0s'; // Instant animation with SSE

    if (item.success) {
      processedVideos.push(item);
      card.innerHTML = `
        <img src="${item.cover}" alt="Cover" class="card-img" crossorigin="anonymous" referrerpolicy="no-referrer">
        <div class="card-content">
          <span class="badge ready">Listo</span>
          <h3 class="card-title" title="${item.title}">${item.title}</h3>
          <p class="card-url" title="${item.url}">${item.url}</p>
          <div class="card-actions">
            <button class="btn success-btn btn-download-single" data-url="${item.play}" data-id="${item.id}">Descargar MP4</button>
          </div>
        </div>
      `;
    } else {
      card.innerHTML = `
        <div class="card-img" style="display:flex;align-items:center;justify-content:center;background:#ffebe9;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--error)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <div class="card-content">
          <span class="badge error">Error</span>
          <p class="card-url" title="${item.url}">${item.url}</p>
          <p class="error-msg">${item.error}</p>
        </div>
      `;
    }
    
    resultsSection.appendChild(card);
    
    if (item.success) {
      const newBtn = card.querySelector('.btn-download-single');
      newBtn.addEventListener('click', (e) => {
        const url = e.target.getAttribute('data-url');
        const id = e.target.getAttribute('data-id');
        downloadVideo(url, `tiktok-${id}.mp4`, e.target);
      });
    }
  }

  async function downloadVideo(playUrl, filename, buttonElement) {
    if (buttonElement) {
      const originalText = buttonElement.textContent;
      buttonElement.textContent = 'Descargando...';
      buttonElement.disabled = true;
    }

    try {
      const proxyUrl = `/api/download?url=${encodeURIComponent(playUrl)}&filename=${encodeURIComponent(filename)}`;
      
      const response = await fetch(proxyUrl);
      if (!response.ok) throw new Error('Error al descargar');
      
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      
      if (buttonElement) {
        buttonElement.textContent = '¡Descargado!';
        buttonElement.classList.remove('success-btn');
        buttonElement.classList.add('secondary-btn');
      }
    } catch (error) {
      console.error(error);
      showToast('Error en la descarga', 'error');
      if (buttonElement) {
        buttonElement.textContent = 'Reintentar';
        buttonElement.disabled = false;
      }
    }
  }

  function updateProgress(current, total) {
    progressText.textContent = `${current} / ${total} videos descargados`;
    const percentage = total === 0 ? 0 : (current / total) * 100;
    progressBarFill.style.width = `${percentage}%`;
  }

  btnDownloadAll.addEventListener('click', async () => {
    if (processedVideos.length === 0) return;
    
    btnDownloadAll.disabled = true;
    let completed = 0;
    
    updateProgress(0, processedVideos.length);

    for (const video of processedVideos) {
      try {
        await downloadVideo(video.play, `tiktok-${video.id}.mp4`, null);
        completed++;
        updateProgress(completed, processedVideos.length);
        
        // Wait 800ms between downloads to avoid saturating
        if (completed < processedVideos.length) {
          await new Promise(resolve => setTimeout(resolve, 800));
        }
      } catch (err) {
        console.error("Error downloading", video.id, err);
      }
    }

    btnDownloadAll.textContent = '¡Todos completados!';
    showToast('Descarga masiva finalizada', 'success');
  });

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    container.appendChild(toast);
    
    setTimeout(() => {
      if (container.contains(toast)) {
        toast.remove();
      }
    }, 3000);
  }
});
