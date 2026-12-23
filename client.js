window.__ModuleLoader__.load({
  id: 'dsh-sidebar-fold',
  factory(require) {
    var module = { exports: {} }
    var exports = module.exports

    /**
     * Fold the global panel launchers of the left sidebar.
     *
     * The sidebar shell renders its panel rows itself (`sidebar.panellist` is
     * only the icon seat), so this bundle does not replace any slot: it hangs
     * one chevron on the rows' container and keeps every row after the first
     * hidden while folded. The state survives a reload in localStorage; the
     * control disappears in the collapsed rail, where the rows are icons.
     */

    const STORAGE_KEY = 'dsh.sidebar-fold.v1'
    const RAIL_MAX_WIDTH = 120
    const CHEVRON_UP = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 10L8 6L12 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    const CHEVRON_DOWN = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

    const CSS = `
.dsh-fold-button{position:absolute;top:5px;right:2px;z-index:2;display:inline-flex;align-items:center;justify-content:center;
  width:24px;height:26px;padding:0;border:none;border-radius:6px;cursor:pointer;
  color:var(--dsw-alias-label-secondary,#8a8a8a);background:transparent;opacity:.45;
  transition:opacity .12s ease,background-color .12s ease}
.dsh-fold-button:hover{opacity:1;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.dsh-fold-button:focus-visible{opacity:1;outline:2px solid var(--dsw-alias-state-business-primary,#4d6bfe);outline-offset:-2px}
.dsh-fold-button svg{display:block}
`

    /** Read the remembered fold state. */
    function readFolded() {
      try {
        return window.localStorage.getItem(STORAGE_KEY) === '1'
      } catch {
        return false
      }
    }

    /** Store the fold state, ignoring a storage that refuses writes. */
    function writeFolded(folded) {
      try {
        window.localStorage.setItem(STORAGE_KEY, folded ? '1' : '0')
      } catch {
        /* private mode and quota errors leave the state in memory only */
      }
    }

    /**
     * Find the panel-row container: the nav whose own children include the
     * More launcher (a row button with `aria-haspopup="menu"`).
     * @returns the container, or null while the shell has not rendered it.
     */
    function findPanelList() {
      const navs = document.querySelectorAll('nav')
      for (const nav of navs) {
        // The More launcher can sit on the row button itself or inside a wrapper span.
        if (nav.querySelector('button[aria-haspopup="menu"]') === null) continue
        let rows = 0
        for (const child of nav.children) {
          if (child.tagName === 'BUTTON' || child.querySelector('button') !== null) rows += 1
        }
        if (rows >= 2) return nav
      }
      return null
    }

    /**
     * Mount the fold control over the panel rows.
     * @param ctx - the plugin context; `effect` owns the teardown.
     */
    function apply(ctx) {
      const state = {
        folded: readFolded(),
        nav: null,
        button: null,
        style: null,
        observer: null,
        resize: null,
        frame: 0,
      }

      // A row is a direct child button or a wrapper that holds one (the More launcher's anchor).
      const rows = () => (state.nav === null
        ? []
        : Array.from(state.nav.children)
          .filter((el) => el !== state.button && (el.tagName === 'BUTTON' || el.querySelector('button') !== null)))

      /** Reflect the current state on the rows, the chevron, and its tooltip. */
      function paint() {
        state.frame = 0
        const nav = state.nav
        const button = state.button
        if (nav === null || button === null || !nav.isConnected) return
        const list = rows()
        const rail = nav.offsetWidth > 0 && nav.offsetWidth < RAIL_MAX_WIDTH
        const hide = state.folded && !rail && list.length > 1
        for (let index = 0; index < list.length; index += 1) {
          list[index].style.display = hide && index > 0 ? 'none' : ''
        }
        button.style.display = rail ? 'none' : ''
        button.innerHTML = state.folded ? CHEVRON_DOWN : CHEVRON_UP
        const label = state.folded ? 'Развернуть меню плагинов' : 'Свернуть меню плагинов'
        button.title = label
        button.setAttribute('aria-label', label)
        button.setAttribute('aria-expanded', state.folded ? 'false' : 'true')
      }

      /** Coalesce repaints from the mutation stream into one per frame. */
      function schedule() {
        if (state.frame !== 0) return
        state.frame = window.requestAnimationFrame(paint)
      }

      /** Fold or unfold and remember the choice. */
      function toggle() {
        state.folded = !state.folded
        writeFolded(state.folded)
        paint()
      }

      /** Create the chevron once the container exists, and keep it last. */
      function mount() {
        const nav = findPanelList()
        if (nav === null) return false
        if (nav !== state.nav) {
          nav.style.position = 'relative'
          state.nav = nav
        }
        if (state.button === null) {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'dsh-fold-button'
          button.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopPropagation()
            toggle()
          })
          state.button = button
          state.resize = new ResizeObserver(schedule)
          state.resize.observe(nav)
          state.observer = new MutationObserver(schedule)
          state.observer.observe(nav, { childList: true })
        }
        if (state.button.parentNode !== nav || nav.lastElementChild !== state.button) {
          nav.appendChild(state.button)
        }
        paint()
        return true
      }

      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-sidebar-fold'
        style.textContent = CSS
        document.head.appendChild(style)
        state.style = style

        mount()
        // The sidebar mounts after the boot graph, so the container arrives later.
        const boot = new MutationObserver(() => {
          if (state.nav === null || !state.nav.isConnected) mount()
        })
        boot.observe(document.body, { childList: true, subtree: true })

        return () => {
          boot.disconnect()
          state.observer?.disconnect()
          state.resize?.disconnect()
          state.observer = null
          state.resize = null
          if (state.frame !== 0) window.cancelAnimationFrame(state.frame)
          state.frame = 0
          if (state.nav !== null) {
            for (const row of rows()) row.style.display = ''
            state.nav.style.position = ''
          }
          state.button?.remove()
          state.button = null
          state.nav = null
          state.style?.remove()
          state.style = null
        }
      }, 'sidebar-fold: panel rows')
    }

    exports.inject = []
    exports.apply = apply
    return module.exports
  },
})
