export interface InternetStatus {
  state: 'closed' | 'opening' | 'open' | 'failed'
  address?: string
  message?: string
  isReplaced?: boolean
}
