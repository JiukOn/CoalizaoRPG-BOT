export const getPublicInvite = (address: string, code: string) => `${new URL('player.html', address).href}?${new URLSearchParams({ code }).toString()}`
