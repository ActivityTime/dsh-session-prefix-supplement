/**
 * dsh-session-prefix-supplement — 浏览器侧（独立侧边栏配置页）
 *
 * 只做界面：所有读写都通过 tavernUi.callHost() 调宿主侧的 5 个处理函数。
 * 通过 tavernUi.registerPanel() 注册成侧栏 Tab（DSHT 3.5 官方插件面板接口）。
 *
 * 布局要点（v1.0.1 修正）：
 *   · 根容器是唯一滚动容器，直接子项一律 flex:none —— 防止条目列表被压缩后
 *     内容溢出压住底部按钮（v1.0.0 的「按钮浮在条目上」就是这里塌的）
 *   · 操作区做成 sticky 页脚，滚动时始终贴在面板底部
 *   · 「全局默认」不再折叠，避免找不到设置默认的入口
 */

window.__ModuleLoader__.load({
  id: 'dsh-session-prefix-supplement',
  factory: require => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require('react')
    var h = React.createElement

    var PLUGIN = 'dsh-session-prefix-supplement'
    var CSS_ID = 'spx-style'

    var css = [
      '.spx-root{display:flex;flex-direction:column;gap:9px;padding:12px 12px 0;font-size:13px;line-height:1.55;height:100%;max-height:100%;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;box-sizing:border-box;color:var(--dsh-tavern-accent-ink,var(--fork-ink,CanvasText));}',
      /* 关键：所有直接子项都不许被压缩，条目再多也只往下长，不会盖住页脚 */
      '.spx-root > *{flex:0 0 auto;}',
      '.spx-head{display:flex;flex-direction:column;gap:2px;}',
      '.spx-title{font-size:15px;font-weight:700;}',
      '.spx-sub{font-size:11px;opacity:.72;}',
      '.spx-badges{display:flex;flex-wrap:wrap;gap:6px;}',
      '.spx-badge{padding:2px 8px;border-radius:999px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.3));background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));font-size:11px;}',
      '.spx-badge.on{border-color:var(--dsh-tavern-accent-active,currentColor);background:color-mix(in srgb,var(--dsh-tavern-accent-active,CanvasText) 12%,transparent);}',
      '.spx-panel{padding:8px 9px;border-radius:9px;background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));display:flex;flex-direction:column;gap:8px;}',
      '.spx-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.spx-label{font-size:11px;opacity:.75;min-width:3.2em;}',
      '.spx-select,.spx-input{padding:4px 7px;border-radius:7px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:12px;max-width:100%;}',
      '.spx-select{flex:1 1 12em;min-width:0;}',
      '.spx-btn{padding:4px 10px;border-radius:8px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.35));background:var(--dsh-tavern-accent-soft,rgba(127,127,127,.1));color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;}',
      '.spx-btn:disabled{opacity:.45;cursor:default;}',
      '.spx-btn.primary{background:var(--dsh-tavern-accent-active,CanvasText);color:Canvas;border-color:transparent;}',
      '.spx-list{display:flex;flex-direction:column;gap:6px;}',
      '.spx-item{border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.28));border-radius:9px;padding:6px 8px;display:flex;flex-direction:column;gap:4px;}',
      '.spx-item.on{border-color:var(--dsh-tavern-accent-active,currentColor);background:color-mix(in srgb,var(--dsh-tavern-accent-active,CanvasText) 8%,transparent);}',
      '.spx-item-top{display:flex;align-items:flex-start;gap:7px;}',
      '.spx-check{margin-top:3px;flex:none;}',
      '.spx-item-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;}',
      '.spx-item-title{font-size:12.5px;font-weight:600;word-break:break-word;}',
      '.spx-item-meta{font-size:10.5px;opacity:.66;display:flex;gap:8px;flex-wrap:wrap;}',
      '.spx-tag{font-size:10px;padding:0 5px;border-radius:999px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.4));}',
      '.spx-tag.off{opacity:.6;}',
      '.spx-tag.constant{border-color:var(--dsh-tavern-accent-active,currentColor);}',
      '.spx-prev{font-size:11px;opacity:.85;white-space:pre-wrap;word-break:break-word;border-top:1px dashed var(--dsh-tavern-accent-border,rgba(127,127,127,.3));padding-top:4px;}',
      '.spx-empty{font-size:12px;opacity:.7;padding:6px 2px;}',
      '.spx-actions{display:flex;flex-wrap:wrap;gap:6px;}',
      '.spx-msg{font-size:11.5px;}',
      '.spx-msg.err{color:var(--dsh-tavern-accent-error,#c64545);}',
      '.spx-msg.ok{color:var(--dsh-tavern-accent-active,currentColor);}',
      '.spx-btn.small{padding:2px 7px;font-size:11px;}',
      '.spx-defaults{display:flex;flex-direction:column;gap:4px;}',
      '.spx-default-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;}',
      '.spx-inline{display:flex;align-items:center;gap:4px;font-size:11.5px;}',
      '.spx-default-text{flex:1 1 6em;min-width:0;opacity:.68;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.spx-note{font-size:11px;opacity:.7;}',
      '.spx-lock{font-size:12px;opacity:.8;padding:8px;border-radius:9px;background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));}',
      /* 页脚：贴在面板底部，滚动时始终可见 */
      '.spx-footer{position:sticky;bottom:0;z-index:2;display:flex;flex-direction:column;gap:6px;margin-top:auto;padding:8px 0 10px;border-top:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.3));background:var(--fk-current-bgSolid,Canvas);}',
    ].join('\n')

    function ensureStyle() {
      if (typeof document === 'undefined') return
      var style = document.getElementById(CSS_ID)
      if (!style) {
        style = document.createElement('style')
        style.id = CSS_ID
        document.head.appendChild(style)
      }
      if (style.textContent !== css) style.textContent = css
    }

    function fmtNum(value) {
      var n = Number(value) || 0
      if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万'
      return String(n)
    }

    function sourceLabel(source) {
      if (source === 'session') return '本局自定义'
      if (source === 'default') return '跟随全局默认'
      if (source === 'off') return '本局已关闭'
      return '未启用'
    }

    function Panel(props) {
      var ui = props.ui
      var gameId = String(props.gameId || '')
      var visible = props.visible !== false

      var snapState = React.useState(null)
      var snap = snapState[0], setSnap = snapState[1]
      var selState = React.useState([])
      var selected = selState[0], setSelected = selState[1]
      var bookState = React.useState('')
      var draftBook = bookState[0], setDraftBook = bookState[1]
      var queryState = React.useState('')
      var query = queryState[0], setQuery = queryState[1]
      var openState = React.useState({})
      var openIds = openState[0], setOpenIds = openState[1]
      var msgState = React.useState({ kind: '', text: '' })
      var msg = msgState[0], setMsg = msgState[1]
      var busyState = React.useState(false)
      var busy = busyState[0], setBusy = busyState[1]
      var loadedRef = React.useRef('')

      function call(name, args) {
        return ui.callHost(PLUGIN + '.' + name, args || {})
      }

      function say(kind, text) {
        setMsg({ kind: kind, text: text || '' })
      }

      function applySnapshot(next, keepSelection) {
        if (!next) return
        setSnap(next)
        var record = next.record
        var pick = record ? record.selected : (next.effective ? next.effective.selected : [])
        if (!keepSelection) setSelected(Array.isArray(pick) ? pick.slice() : [])
        var focus = (record && record.worldbook) || (next.effective && next.effective.worldbook) || (next.defaults && next.defaults.worldbook) || ''
        if (!keepSelection || !draftBook) setDraftBook(focus)
      }

      function refresh(keepSelection) {
        if (!gameId) return
        setBusy(true)
        call('state', { gameId: gameId }).then(function (next) {
          applySnapshot(next, keepSelection === true)
          say('', '')
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () {
          setBusy(false)
        })
      }

      React.useEffect(function () {
        if (!gameId) return
        ensureStyle()
        if (loadedRef.current === gameId) return
        loadedRef.current = gameId
        refresh(false)
      }, [gameId])

      React.useEffect(function () {
        if (!visible || !gameId) return
        if (loadedRef.current !== gameId) return
        call('state', { gameId: gameId }).then(function (next) {
          if (next) applySnapshot(next, true)
        }, function () {})
      }, [visible])

      function chooseBook(pathValue) {
        if (!pathValue) {
          setDraftBook('')
          setSelected([])
          return
        }
        setBusy(true)
        call('book', { worldbook: pathValue }).then(function (reply) {
          setDraftBook(pathValue)
          setSnap(function (prev) {
            if (!prev) return prev
            return Object.assign({}, prev, { book: reply.book })
          })
          var defaults = snap && snap.defaults
          if (defaults && defaults.worldbook === pathValue) {
            setSelected((defaults.selected || []).slice())
            say('', '已载入全局默认的勾选，点「保存到本局」才会写进这一局')
          } else {
            setSelected([])
            say('', '')
          }
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () { setBusy(false) })
      }

      function toggle(id) {
        setSelected(function (prev) {
          var has = prev.indexOf(id) >= 0
          return has ? prev.filter(function (item) { return item !== id }) : prev.concat([id])
        })
      }

      function saveSession() {
        if (!draftBook) { say('err', '先选一本世界书'); return }
        setBusy(true)
        call('save', { gameId: gameId, worldbook: draftBook, selected: selected }).then(function (reply) {
          applySnapshot(reply.state, false)
          var count = reply.state && reply.state.record ? reply.state.record.selected.length : selected.length
          say('ok', '已写入本局：' + count + ' 条固定加到系统提示前缀，下一轮生效')
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () { setBusy(false) })
      }

      function clearSession() {
        setBusy(true)
        call('clear', { gameId: gameId }).then(function (reply) {
          applySnapshot(reply.state, false)
          say('ok', '已清除本局记录，改为跟随全局默认')
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () { setBusy(false) })
      }

      function offSession() {
        setBusy(true)
        call('save', { gameId: gameId, off: true }).then(function (reply) {
          applySnapshot(reply.state, false)
          setSelected([])
          say('ok', '本局已关闭固定前缀补充')
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () { setBusy(false) })
      }

      function setDefaults(on, worldbook, selection) {
        setBusy(true)
        call('defaults', { gameId: gameId, on: on, worldbook: worldbook || '', selected: selection || [] }).then(function (reply) {
          if (reply.state) applySnapshot(reply.state, false)
          say('ok', '全局默认已更新：' + (on === false ? '已关闭默认开启' : '新会话将自动套用 ' + (selection || []).length + ' 条'))
        }, function (error) {
          say('err', String((error && error.message) || error))
        }).then(function () { setBusy(false) })
      }

      if (!gameId) {
        return h('div', { className: 'spx-root' },
          h('div', { className: 'spx-lock' }, '请先打开一局游戏，再打开这个面板。'))
      }

      var entries = (snap && snap.book && snap.book.entries) || []
      var lowerQuery = query.trim().toLowerCase()
      var filtered = entries.filter(function (entry) {
        if (!lowerQuery) return true
        return entry.title.toLowerCase().indexOf(lowerQuery) >= 0 ||
          String(entry.preview || '').toLowerCase().indexOf(lowerQuery) >= 0
      })
      var selectedChars = entries.reduce(function (sum, entry) {
        return selected.indexOf(entry.id) >= 0 ? sum + entry.chars + entry.title.length + 3 : sum
      }, 0)
      var effective = (snap && snap.effective) || { source: 'none', selected: [], chars: 0, entries: [] }
      var defaults = (snap && snap.defaults) || { on: true, worldbook: '', selected: [] }
      var books = (snap && snap.books) || []
      var defaultBookName = ((books.filter(function (book) { return book.path === defaults.worldbook; })[0] || {}).name) || defaults.worldbook
      var isDraftDefault = defaults.worldbook === draftBook && draftBook &&
        selected.length === (defaults.selected || []).length &&
        (defaults.selected || []).every(function (id) { return selected.indexOf(id) >= 0 })
      var dirty = snap && (function () {
        var record = snap.record
        if (!record) return selected.length > 0
        if (record.off) return false
        if (draftBook !== record.worldbook || selected.length !== record.selected.length) return true
        return record.selected.some(function (id) { return selected.indexOf(id) < 0 })
      })()

      return h('div', { className: 'spx-root' },
        h('div', { className: 'spx-head' },
          h('div', { className: 'spx-title' }, '会话级固定前缀补充'),
          h('div', { className: 'spx-sub' }, '世界书当偏好库 · 勾选按会话绑定 · 固定写进系统提示前缀（每轮生效）')),

        h('div', { className: 'spx-badges' },
          h('span', { className: 'spx-badge on' }, '当前：' + sourceLabel(effective.source)),
          h('span', { className: 'spx-badge' }, '生效 ' + (effective.selected ? effective.selected.length : 0) + ' 条'),
          h('span', { className: 'spx-badge' }, '约 ' + fmtNum(effective.chars) + ' 字'),
          h('span', { className: 'spx-badge' }, '存储：' + (snap && snap.kind === 'game' ? '本局数据' : (snap && snap.kind === 'local' ? '插件本局表' : '未写入'))),
          h('span', { className: 'spx-badge' }, defaults.on ? '默认：开（' + (defaults.selected ? defaults.selected.length : 0) + ' 条）' : '默认：关')),

        effective.missing && effective.missing.length
          ? h('div', { className: 'spx-msg err' }, '有 ' + effective.missing.length + ' 条勾选项在书里已找不到（书被改动过），建议重新勾选并保存')
          : null,

        h('div', { className: 'spx-panel' },
          h('div', { className: 'spx-row' },
            h('span', { className: 'spx-label' }, '世界书'),
            h('select', {
              className: 'spx-select',
              value: draftBook,
              disabled: busy,
              onChange: function (event) { chooseBook(event.target.value) },
            },
              h('option', { value: '' }, '（未选）'),
              books.map(function (book) {
                return h('option', { key: book.path, value: book.path },
                  book.name + (book.count >= 0 ? '（' + book.count + ' 条）' : '（读取失败）'))
              })),
            h('button', { className: 'spx-btn', disabled: busy, onClick: function () { refresh(false) } }, '刷新')),
          h('div', { className: 'spx-row' },
            h('span', { className: 'spx-label' }, '搜索'),
            h('input', {
              className: 'spx-input',
              style: { flex: '1 1 auto' },
              value: query,
              placeholder: '按标题或正文过滤',
              onChange: function (event) { setQuery(event.target.value) },
            }),
            h('span', { className: 'spx-note' }, '已勾 ' + selected.length + ' 条 · 约 ' + fmtNum(selectedChars) + ' 字'))),

        h('div', { className: 'spx-list' },
          !draftBook
            ? h('div', { className: 'spx-empty' }, '先在上面选一本世界书；书里的条目就是可勾选的补充项（正本仍在世界书里，用「世界书编辑器」增删改）。')
            : null,
          draftBook && !filtered.length
            ? h('div', { className: 'spx-empty' }, query ? '没有匹配的条目' : '这本世界书没有可读条目')
            : null,
          filtered.map(function (entry) {
            var on = selected.indexOf(entry.id) >= 0
            var expanded = Boolean(openIds[entry.id])
            return h('div', { key: entry.id, className: 'spx-item' + (on ? ' on' : '') },
              h('div', { className: 'spx-item-top' },
                h('input', {
                  className: 'spx-check',
                  type: 'checkbox',
                  checked: on,
                  onChange: function () { toggle(entry.id) },
                }),
                h('div', { className: 'spx-item-main' },
                  h('div', {
                    className: 'spx-item-title',
                    style: { cursor: 'pointer' },
                    onClick: function () {
                      setOpenIds(function (prev) {
                        var next = Object.assign({}, prev)
                        if (next[entry.id]) delete next[entry.id]
                        else next[entry.id] = true
                        return next
                      })
                    },
                    title: '点标题展开/收起预览',
                  }, entry.title),
                  h('div', { className: 'spx-item-meta' },
                    h('span', null, 'uid ' + entry.id),
                    h('span', null, fmtNum(entry.chars) + ' 字'),
                    entry.constant ? h('span', { className: 'spx-tag constant' }, '世界书常驻') : null,
                    entry.disabled ? h('span', { className: 'spx-tag off' }, '世界书内停用') : null))),
              expanded && entry.preview ? h('div', { className: 'spx-prev' }, entry.preview) : null)
          })),

        // 全局默认：不再折叠，直接可见

        h('div', { className: 'spx-note' },
          '世界书目录：' + ((snap && snap.dataRoot) || '—') + '\\resources\\worldbooks'),
        h('div', { className: 'spx-note' },
          '注入方式：tavern.promptSection 固定段（系统提示前缀，每轮重算）；单段上限 8000 字，本插件按 7800 字切成 ' +
          ((snap && snap.limits && snap.limits.slots) || 6) + ' 段。改条目请用「世界书编辑器」；本插件只读世界书、不写世界书。'),

        h('div', { className: 'spx-footer' },
          // 全局默认固定在页脚，不跟着列表跑到末尾
          h('div', { className: 'spx-defaults' },
            h('div', { className: 'spx-default-line' },
              h('label', { className: 'spx-inline' },
                h('input', {
                  type: 'checkbox',
                  checked: defaults.on !== false,
                  disabled: busy,
                  onChange: function (event) { setDefaults(event.target.checked, defaults.worldbook, defaults.selected) },
                }),
                '默认开启'),
              h('span', { className: 'spx-default-text' },
                defaults.worldbook
                  ? defaultBookName + ' · ' + (defaults.selected ? defaults.selected.length : 0) + ' 条'
                  : '未设默认'),
              h('button', {
                className: 'spx-btn small',
                disabled: busy || !draftBook || !selected.length,
                onClick: function () { setDefaults(true, draftBook, selected) },
                title: '把当前世界书 + 勾选存为新会话的默认',
              }, isDraftDefault ? '已是默认（重存）' : '设为默认'),
              h('button', {
                className: 'spx-btn small',
                disabled: busy || !defaults.worldbook,
                onClick: function () { setDefaults(defaults.on !== false, '', []) },
              }, '清除'))),
          h('div', { className: 'spx-actions' },
            h('button', { className: 'spx-btn primary', disabled: busy || !draftBook, onClick: saveSession }, '保存到本局'),
            h('button', {
              className: 'spx-btn',
              disabled: busy || !entries.length,
              onClick: function () {
                setSelected(function (prev) {
                  var next = prev.slice()
                  filtered.forEach(function (entry) { if (next.indexOf(entry.id) < 0) next.push(entry.id) })
                  return next
                })
              },
            }, '全选当前列表'),
            h('button', { className: 'spx-btn', disabled: busy, onClick: function () { setSelected([]) } }, '清空勾选'),
            h('button', { className: 'spx-btn', disabled: busy, onClick: clearSession }, '跟随全局默认'),
            h('button', { className: 'spx-btn', disabled: busy, onClick: offSession }, '本局关闭')),
          dirty ? h('div', { className: 'spx-msg' }, '有未保存的改动：点「保存到本局」才会生效。') : null,
          msg.text ? h('div', { className: 'spx-msg ' + msg.kind }, msg.text) : null)
      )
    }

    exports.apply = function (ctx) {
      ctx.effect(function () {
        var ui = ctx.tavernUi
        if (!ui) return
        return ui.registerPanel({
          id: 'settings',
          title: '前缀补充',
          render: function (props) { return h(Panel, { ui: ui, gameId: props.gameId, visible: props.visible }) },
        })
      }, 'session-prefix-supplement.panel')
    }

    module.exports.inject = ['tavernUi']

    return module.exports
  },
})
