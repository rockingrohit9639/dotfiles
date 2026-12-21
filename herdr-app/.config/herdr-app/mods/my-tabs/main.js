import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, panes, run, openOverlay, props, theme, window, shared, setShared, layout, settings, nextCommand } from "herdr";

const GAP = 3;

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

/** The tab's name, or its agent's live title when nobody named it */
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  const path = /^[~/]/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return !tab.named && telling ? live : base;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class Tabs extends View {
  init(_props, cx) {
    this.overflow = Boolean(props()?.overflow);
    this.pressed = null;
    if (this.overflow) return;
    this.widths = {};
    this.barWidth = 0;
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (command === "titles") setShared("my-tabs.titles", !shared("my-tabs.titles"));
        else this.togglePanel(command);
      }
    });
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
  }

  togglePanel(id) {
    const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
    if (panel && !panel.hidden && body?.active === id) run("layout.hide", { id: "panel" });
    else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  /** How many tabs fit in the top bar */
  fitting(shown) {
    let used = -GAP;
    const first = shown.findIndex(c => (used += GAP + (this.widths[c.id] ?? 0)) > this.barWidth);
    return first === -1 ? shown.length : first;
  }

  /** Shows the side list while tabs overflow the top bar */
  publish(space, fit, overflowing) {
    const last = shared("my-tabs.fit");
    if (last?.space !== space?.id || last?.fit !== fit) setShared("my-tabs.fit", { space: space?.id, fit });
    if (overflowing === this.overflowShown) return;
    this.overflowShown = overflowing;
    run(overflowing ? "layout.show" : "layout.hide", { id: "tabs-overflow" });
  }

  /** One tab, as a pill in the top bar or a row in the side list */
  tab(c, i, space, shown, row) {
    const t = theme();
    const stop = (_e, cx) => cx.stop_propagation();
    const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
    const program = lead?.program;
    const name = label(c, lead);
    const status = c.status === "working"
      ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)
      : c.status === "blocked" || c.status === "done" ? div().size(6).flex_none().rounded(3).bg(t[c.status]) : null;
    const base = h_flex().id(`tab-${c.id}`).px(10).gap(7).rounded(7).flex_none().text_size(12.8)
      .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
      .hover(s => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
      .on_mouse_up("left", () => {
        const from = this.pressed; this.pressed = null;
        if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
        else run("tab.select", { id: c.id });
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
      .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).flex_none().text_color(t.muted) : image(program.icon).size(14).flex_none()));
    const close = div().id(`close-${c.id}`).flex_none().text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12));
    const title = c.zoomed ? `${name} Z` : name;
    const titles = shared("my-tabs.titles") === true;
    if (row) {
      return base.w_full().py(7).items_start().tooltip(name)
        .when(titles, el => el.child(div().flex_1().min_w(0).whitespace_normal().child(title)))
        .when(Boolean(status), el => el.child(div().h(18).flex().items_center().child(status)))
        .when(c.active && !status, el => el.child(div().h(18).flex().items_center().child(close)));
    }
    return base.h(29).items_center().tooltip(name)
      .when(titles, el => el.child(div().max_w(220).truncate().child(title)))
      .when(Boolean(status), el => el.child(status))
      .when(c.active, el => el.child(close));
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    if (this.overflow) {
      const published = shared("my-tabs.fit");
      const fit = published?.space === space?.id ? published.fit : shown.length;
      return v_flex().size_full().min_h(0).bg(t.chrome).rounded(10).border(1).border_color(t.border)
        .on_mouse_up("left", () => { this.pressed = null; })
        .child(h_flex().h(36).flex_none().px(14).items_center().text_size(12).text_color(t.dim).child(`More tabs · ${shown.length - fit}`))
        .child(v_flex().id("overflow-list").flex_1().min_h(0).px(6).pb(6).gap(GAP).overflow_y_scrollbar()
          .children(shown.slice(fit).map((c, j) => this.tab(c, fit + j, space, shown, true))));
    }
    const fit = this.fitting(shown);
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "workflows"];
    this.syncPanel(space, panel, body, enabled);
    this.publish(space, fit, fit < shown.length);
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next"); })
      .child(h_flex().id("tab-row").flex_1().min_w(0).h_full().items_center().gap(GAP).overflow_hidden()
        .on_size_change((size, cx) => { if (size.width !== this.barWidth) { this.barWidth = size.width; cx.notify(); } })
        .children(shown.map((c, i) => this.tab(c, i, space, shown, false)
          .on_size_change((size, cx) => { if (size.width !== this.widths[c.id]) { this.widths[c.id] = size.width; cx.notify(); } })
          .when(i >= fit, el => el.invisible()))));
  }
}
