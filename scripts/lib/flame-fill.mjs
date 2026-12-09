// Counts controls inside a scope that carry the flame-500 fill, i.e. the screen's primary actions.
// The flame colour is resolved through a probe element so the check follows the token, not a literal.
export async function flameFilledCount(locator) {
  return locator.evaluate((scope) => {
    const probe = document.createElement('div')
    probe.style.backgroundColor = 'var(--color-flame-500)'
    document.body.appendChild(probe)
    const flame = getComputedStyle(probe).backgroundColor
    probe.remove()
    return [...scope.querySelectorAll('button, [role="button"], a')].filter(
      (el) => getComputedStyle(el).backgroundColor === flame,
    ).length
  })
}
