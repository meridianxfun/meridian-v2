// Injects inpage.js into the page's MAIN world at document_start for EIP-1193 & EIP-6963
(function injectMeridianProvider() {
  try {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("inpage.js");
    script.async = false;
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();
  } catch {
    // ignore non-HTML documents
  }
})();

// Bridge: inpage -> background
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const msg = event.data;
  if (!msg || msg.target !== "MERIDIAN_CONTENT_REQ") return;

  chrome.runtime.sendMessage(
    {
      target: "MERIDIAN_BG_RPC",
      method: msg.method,
      params: msg.params || [],
    },
    (resp) => {
      const errMsg =
        chrome.runtime.lastError?.message || (!resp?.ok ? resp?.error || "Request failed" : null);
      window.postMessage(
        {
          target: "MERIDIAN_INPAGE_RES",
          id: msg.id,
          ok: !errMsg,
          result: resp?.result,
          error: errMsg,
        },
        "*"
      );
    }
  );
});

// Bridge: background events -> inpage
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.target === "MERIDIAN_EVENT") {
    window.postMessage(
      {
        target: "MERIDIAN_INPAGE_EVENT",
        event: msg.event,
        data: msg.data,
      },
      "*"
    );
  }
});
