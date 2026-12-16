'use strict';

const YJReleaseView = (() => {
  function add(parent, tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function open(trigger, platform, version) {
    const dialog = add(document.body, 'dialog', 'yj-news');
    dialog.setAttribute('aria-labelledby', 'yj-news-title');
    const head = add(dialog, 'header', 'yj-news-head');
    const heading = add(head, 'div', 'yj-news-heading');
    const title = add(heading, 'h2', '', '更新公告');
    title.id = 'yj-news-title';
    const label = add(heading, 'p', '', platform + ' · 当前版本 ' + version);
    const close = add(head, 'button', 'yj-news-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭公告');
    close.onclick = () => dialog.close();

    const list = add(dialog, 'section', 'yj-news-list');
    const footer = add(dialog, 'footer', 'yj-news-footer');
    const status = add(footer, 'p', 'yj-news-status');
    status.setAttribute('role', 'status');
    const actions = add(footer, 'div', 'yj-news-actions');

    function action(text, primary = false) {
      const button = add(actions, 'button', primary ? 'yj-news-action primary' : 'yj-news-action', text);
      button.type = 'button';
      return button;
    }
    function draw(entries) {
      const expanded = new Set(Array.from(list.querySelectorAll('details[open]'), row => row.dataset.release));
      const previousFirst = list.firstElementChild?.dataset.release;
      list.replaceChildren();
      entries.forEach((entry, index) => {
        const row = add(list, 'details', 'yj-news-entry' + (!index ? ' latest' : ''));
        row.dataset.release = entry.version;
        row.open = expanded.has(entry.version) || (index === 0 && entry.version !== previousFirst);
        const summary = add(row, 'summary', 'yj-news-entry-head');
        const headline = add(summary, 'span', 'yj-news-entry-copy');
        add(headline, 'small', '', [entry.date, entry.version].filter(Boolean).join(' · '));
        add(headline, 'strong', '', entry.title);
        add(summary, 'i', 'yj-news-chevron').setAttribute('aria-hidden', 'true');
        add(row, 'p', 'yj-news-body', entry.body);
      });
    }
    dialog.addEventListener('close', () => {
      dialog.remove();
      trigger?.focus();
    }, { once: true });
    dialog.showModal();
    return {dialog, label, draw, status, action};
  }

  return {open};
})();
