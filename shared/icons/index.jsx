/* eslint-disable react-refresh/only-export-components */
import { GLYPHS } from './glyphs.js'

export function Glyph(props) {
  const { name, size = 20, color, style, ...rest } = props
  const [light, shade] = GLYPHS[name] || GLYPHS.caixa
  return (
    <svg
      {...rest}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      fillRule="evenodd"
      aria-hidden="true"
      style={{ flexShrink: 0, ...(color ? { color } : null), ...style }}
    >
      {shade && <path d={shade} opacity="0.5" />}
      <path d={light} />
    </svg>
  )
}

export function drawGlyph(ctx, name, x, y, size, color) {
  const [light, shade] = GLYPHS[name] || GLYPHS.caixa
  const scale = size / 24
  ctx.save()
  ctx.translate(x - size / 2, y - size / 2)
  ctx.scale(scale, scale)
  ctx.fillStyle = color
  if (shade) {
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * 0.5
    ctx.fill(new Path2D(shade), 'evenodd')
    ctx.globalAlpha = alpha
  }
  ctx.fill(new Path2D(light), 'evenodd')
  ctx.restore()
}

function glyph(name) {
  const Icon = (props) => <Glyph name={name} {...props} />
  Icon.displayName = name
  return Icon
}

export const Activity = glyph('pulso')
export const AlertCircle = glyph('aviso')
export const AlertTriangle = glyph('alerta')
export const ArrowLeft = glyph('voltar')
export const ArrowRight = glyph('seta')
export const ArrowRightLeft = glyph('trocar')
export const ArrowUp = glyph('subirSeta')
export const Award = glyph('trofeu')
export const BarChart3 = glyph('metricas')
export const Beer = glyph('caneca')
export const BookOpen = glyph('campanha')
export const Calendar = glyph('calendario')
export const Castle = glyph('castelo')
export const Check = glyph('certo')
export const CheckCircle = glyph('feito')
export const CheckCircle2 = glyph('feito')
export const CheckSquare = glyph('feito')
export const ChevronDown = glyph('abaixo')
export const ChevronLeft = glyph('esquerda')
export const ChevronRight = glyph('direita')
export const ChevronUp = glyph('acima')
export const Circle = glyph('aro')
export const CircleDot = glyph('ponto')
export const Clock = glyph('iniciativa')
export const CloudFog = glyph('neblina')
export const CloudRain = glyph('chuva')
export const CloudSnow = glyph('gelo')
export const Coins = glyph('moedas')
export const Compass = glyph('bussola')
export const Copy = glyph('copiar')
export const Crosshair = glyph('alvo')
export const Crown = glyph('coroa')
export const Dice5 = glyph('d4')
export const Dices = glyph('d20')
export const DoorOpen = glyph('porta')
export const Download = glyph('baixar')
export const Edit3 = glyph('lapis')
export const Eraser = glyph('borracha')
export const Eye = glyph('olho')
export const EyeOff = glyph('oculto')
export const FileCheck = glyph('documento')
export const FileText = glyph('documento')
export const Flame = glyph('fogo')
export const FlaskConical = glyph('frasco')
export const Footprints = glyph('passos')
export const Ghost = glyph('fantasma')
export const Globe = glyph('mundo')
export const Grid3X3 = glyph('grade')
export const GripVertical = glyph('arrastar')
export const Hand = glyph('mover')
export const HardDrive = glyph('servidor')
export const Hash = glyph('etiqueta')
export const Headphones = glyph('fone')
export const Heart = glyph('coracao')
export const History = glyph('iniciativa')
export const Image = glyph('imagem')
export const Layers = glyph('camadas')
export const Layout = glyph('quadro')
export const Loader = glyph('iniciativa')
export const Loader2 = glyph('iniciativa')
export const Lock = glyph('cadeado')
export const LogIn = glyph('entrar')
export const LogOut = glyph('sair')
export const Map = glyph('mapa')
export const MapPin = glyph('marcador')
export const Maximize2 = glyph('ampliar')
export const MessageCircle = glyph('conversa')
export const MessageSquare = glyph('conversa')
export const MessageSquareQuote = glyph('conversa')
export const Mic = glyph('voz')
export const MicOff = glyph('semVoz')
export const Minimize2 = glyph('reduzir')
export const Minus = glyph('min')
export const MinusCircle = glyph('retirar')
export const Moon = glyph('lua')
export const MousePointer2 = glyph('selecionar')
export const Move = glyph('mover')
export const Network = glyph('ligacoes')
export const Package = glyph('caixa')
export const Paintbrush = glyph('pincel')
export const Palette = glyph('pincel')
export const Pen = glyph('lapis')
export const Play = glyph('tocar')
export const Plus = glyph('mais')
export const PlusCircle = glyph('incluir')
export const QrCode = glyph('convite')
export const Radio = glyph('sinal')
export const Redo2 = glyph('refazer')
export const RefreshCw = glyph('renovar')
export const RotateCcw = glyph('renovar')
export const Ruler = glyph('medir')
export const Save = glyph('salvar')
export const Scroll = glyph('pergaminho')
export const ScrollText = glyph('pergaminho')
export const Search = glyph('buscar')
export const Send = glyph('enviar')
export const Server = glyph('servidor')
export const Settings = glyph('ajustes')
export const Shield = glyph('ficha')
export const ShieldAlert = glyph('ficha')
export const ShieldCheck = glyph('ficha')
export const Shirt = glyph('traje')
export const ShoppingCart = glyph('loja')
export const Shuffle = glyph('trocar')
export const Skull = glyph('caveira')
export const Sliders = glyph('regular')
export const Smartphone = glyph('celular')
export const Sparkles = glyph('magia')
export const Square = glyph('aro')
export const Star = glyph('estrela')
export const Store = glyph('loja')
export const Sun = glyph('sol')
export const Swords = glyph('corpo')
export const Tag = glyph('etiqueta')
export const Target = glyph('alvo')
export const Terminal = glyph('comando')
export const ToggleLeft = glyph('desligado')
export const ToggleRight = glyph('ligado')
export const Trash2 = glyph('lixeira')
export const Trees = glyph('madeira')
export const Trophy = glyph('trofeu')
export const Tv = glyph('telao')
export const Type = glyph('texto')
export const Undo2 = glyph('desfazer')
export const Upload = glyph('subir')
export const User = glyph('pessoa')
export const Users = glyph('grupo')
export const Volume2 = glyph('som')
export const VolumeX = glyph('mudo')
export const Wifi = glyph('rede')
export const WifiOff = glyph('semRede')
export const Wrench = glyph('oficina')
export const X = glyph('fechar')
export const Zap = glyph('raio')
export const ZoomIn = glyph('mais')
export const ZoomOut = glyph('min')
