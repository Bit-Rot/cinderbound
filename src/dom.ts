export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node|string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}
