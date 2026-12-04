/* ==========================================================================
   «এখান থেকেই পড়া শুরু» — লেখার পাতার উপরে একটি ছোট সূচি।
   পুরো লেখা আগে থেকেই HTML-এ আছে (সার্চ ইঞ্জিন ও স্ক্রিপ্ট-বন্ধ পাঠকের জন্য),
   তাই এখানে কেবল শিরোনামগুলো খুঁজে নেওয়া হয় আর একটি দ্রুত-লাফ তালিকা বসানো হয়।
   কোনো নতুন ডেটা আনা হয় না — তাই পাতার ওজন বাড়ে না।
   ========================================================================== */
(() => {
  'use strict';

  const body = document.getElementById('read-body');
  if (!body) return;

  const NOTES = new Set(); // একই লেখায় দুইবার সূচি যেন না বসে
  function headings() {
    return [...body.querySelectorAll('h2, h3')]
      .filter(h => h.textContent.trim().length > 1)
      .filter(h => !h.closest('.read-toc'));
  }
  function build() {
    if (body.dataset.loaded !== 'true') return;
    if (NOTES.size) return;
    NOTES.add(1);
    const list = headings();
    if (list.length < 3) return; // ছোট লেখায় সূচির দরকার নেই
    const wrapper = document.createElement('nav');
    wrapper.className = 'article-outline';
    wrapper.setAttribute('aria-label', 'লেখার ভেতরের সূচি');
    const title = document.createElement('b');
    title.textContent = 'এই লেখায়';
    const ul = document.createElement('ul');
    list.slice(0, 40).forEach((heading, index) => {
      if (!heading.id) heading.id = 'read-h-' + index;
      const li = document.createElement('li');
      li.className = heading.tagName === 'H3' ? 'is-sub' : '';
      const a = document.createElement('a');
      a.href = '#' + heading.id;
      a.textContent = heading.textContent.trim().slice(0, 90);
      a.addEventListener('click', event => {
        event.preventDefault();
        heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
        history.replaceState(history.state, '', '#' + heading.id);
      });
      li.append(a);
      ul.append(li);
    });
    const details = document.createElement('details');
    details.className = 'article-outline-box';
    details.open = list.length <= 12;
    const summary = document.createElement('summary');
    summary.textContent = `এই লেখার সূচি (${list.length}টি শিরোনাম)`;
    details.append(summary, ul);
    wrapper.append(title, details);
    const head = body.querySelector('.article-head') || body.firstElementChild;
    if (head && head.nextSibling) body.insertBefore(wrapper, head.nextSibling);
    else body.prepend(wrapper);
  }

  /* লেখার কাঠামো পরে গড়া হয় (app.js), তাই ছোট বিরতিতে দেখা হয় কখন লেখা এসেছে */
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    build();
    if (NOTES.size || tries > 60) clearInterval(wait);
  }, 250);
  build();
})();
