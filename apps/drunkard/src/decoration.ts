const icons = {
  stack: '<rect x="7" y="3" width="13" height="16" rx="2.4"/><path d="M4 7v12a3 3 0 0 0 3 3h10"/>',
  book: '<path d="M12 6C8 3 4 4 2 5v14c3-1 6-2 10 1 4-3 7-2 10-1V5c-2-1-6-2-10 1Zm0 0v14"/>',
  restart: '<path d="M4 4v6h6M4 10a8.3 8.3 0 1 1 1.4 7"/>',
  history: '<path d="M3 4v6h6M3 10a9 9 0 1 1 1.6 7M12 7v5l3 2"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m0-6-6 6"/>',
  draw: '<path d="M6 4l-3 1q-2 .5-1 3L6 20q.5 2 3 1l2-1"/><rect x="8" y="3" width="13" height="17" rx="2.5"/><path d="m14.5 8 2.5 3.5-2.5 3.5-2.5-3.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
}

export function icon(name: keyof typeof icons) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
}

const corner = `<svg class="corner" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.1">
  <path d="M0 94V42Q0 0 42 0H94M7 86V35Q7 7 35 7H86"/>
  <path d="M13 57Q31 51 24 38T17 49M57 13Q51 31 38 24T49 17M13 74Q23 70 21 64T17 67M74 13Q70 23 64 21T67 17"/>
  <path d="M13 58Q18 20 37 31Q48 37 39 42Q29 44 31 35Q32 17 58 13M34 34 19 19"/>
  <path d="M12 12Q18 16 24 16L21 21 16 24Z" fill="currentColor"/>
  <circle cx="13" cy="84" r="1.8" fill="currentColor"/><circle cx="84" cy="13" r="1.8" fill="currentColor"/>
</svg>`
const ornament = `<svg viewBox="0 0 125 36" fill="none" stroke="currentColor" stroke-width="1.2">
  <path d="M1 18H103M40 18Q71 18 80 7Q90-4 96 5Q100 12 92 11Q87 10 91 7M62 18Q88 18 97 25Q103 33 94 32Q89 31 92 28" />
  <path d="M85 17Q99 14 104 8Q104 13 109 18Q102 17 97 21ZM112 18l5-6 5 6-5 6Z" fill="currentColor"/>
  <circle cx="26" cy="18" r="2" fill="currentColor"/>
</svg>`

export function decorate() {
  document.querySelector('.frame')!.innerHTML = corner.repeat(4)
  for (const el of document.querySelectorAll('.ornament')) el.innerHTML = ornament
  for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    el.innerHTML = icon(el.dataset.icon as keyof typeof icons)
  }
}
