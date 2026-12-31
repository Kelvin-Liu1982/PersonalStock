const nav = document.querySelector('nav');
const links = [...nav.querySelectorAll('.chapters a')];
const parts = links.map(link => document.getElementById(link.hash.slice(1)));
function markSection() {
  const limit = nav.offsetHeight + 20;
  let n = 0;
  parts.forEach((part,i) => { if (part.getBoundingClientRect().top <= limit) n = i; });
  if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
    const target = links.findIndex(link => link.hash === location.hash);
    n = target >= 0 && parts[target].getBoundingClientRect().top >= 0 ? target : links.length - 1;
  }
  if (links[n].hasAttribute('aria-current')) return;
  links.forEach(link => link.removeAttribute('aria-current'));
  links[n].setAttribute('aria-current','location');
  const strip = links[n].parentElement;
  if (strip.scrollWidth > strip.clientWidth) {
    strip.scrollLeft = links[n].offsetLeft - (strip.clientWidth - links[n].offsetWidth)/2;
  }
}
for (const event of ['scroll','resize','hashchange']) window.addEventListener(event,markSection,{passive:true});
markSection();
