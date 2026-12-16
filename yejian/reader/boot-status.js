(function () {
  'use strict';

  var waiting;
  function panel() {
    return document.getElementById('yj-startup');
  }

  function update(message, canRetry) {
    var startup = panel();
    if (!startup) return;
    startup.querySelector('[role="status"]').textContent = message;
    startup.querySelector('button').hidden = !canRetry;
  }

  function setDeadline(message, failure, timeout) {
    clearTimeout(waiting);
    update(message, false);
    waiting = setTimeout(function () {
      update(failure, true);
    }, timeout);
  }

  var startup = panel();
  if (!startup) return;
  startup.querySelector('button').addEventListener('click', function () {
    var next = new URL(location.href);
    next.searchParams.set('retry', String(Date.now()));
    location.replace(next.href);
  });
  setDeadline('正在加载页间…', '加载时间有点久。请检查网络，再点「重新加载」。', 12000);

  window.addEventListener('error', function (event) {
    if (!panel()) return;
    if (event.target && event.target.tagName === 'SCRIPT') {
      clearTimeout(waiting);
      update('部分网页文件加载失败，请重新加载。', true);
    } else if (event.error || event.message) {
      clearTimeout(waiting);
      update('页间启动遇到错误，请重新加载。', true);
    }
  }, true);

  window.YJStartup = {
    storage: function () {
      setDeadline('正在读取本机文库…', '本机文库没有响应，请关闭其他页间标签后重试。', 16000);
    },
    fail: function (message) {
      clearTimeout(waiting);
      update(message || '未能打开文库，请重新加载。', true);
    },
    ready: function () { clearTimeout(waiting); }
  };
})();
