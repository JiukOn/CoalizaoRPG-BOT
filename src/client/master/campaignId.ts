export const getCampaignId = (): string | number => Number(localStorage.getItem('vtp-active-campaign')) || 'coalizao'
