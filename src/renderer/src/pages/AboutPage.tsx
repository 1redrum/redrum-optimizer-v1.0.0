import { useTranslation } from 'react-i18next'
import { ExternalLink, Heart } from 'lucide-react'
import logoSrc from '@/assets/logo.png'
import { APP_VERSION } from '@/lib/app-info'

const DONATE_URL = 'https://www.paypal.com/ncp/payment/G6CS3PH7PSAGN'

const details = [
  { label: 'Versión', value: APP_VERSION },
  { label: 'Plataforma', value: 'Windows 10 / 11' },
  { label: 'Desarrollador', value: 'Nyde' },
  { label: 'Licencia', value: 'MIT' }
]

export function AboutPage() {
  const { t } = useTranslation('settings')

  return (
    <div className="about-page animate-fade-in">
      <div className="about-card">
        <div className="about-hero">
          <img src={logoSrc} alt="REDRUM" className="about-logo" />
          <div className="about-hero-copy">
            <h1>REDRUM V{APP_VERSION}</h1>
            <p>Windows Optimizer · Desarrollado por Nyde</p>
            <span className="about-stable">Versión estable</span>
          </div>
        </div>

        <dl className="about-details">
          {details.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="about-support">
        <div className="about-support-icon">
          <Heart className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </div>
        <div className="about-support-copy">
          <strong>{t('supportKudu')}</strong>
          <p>Ayude a financiar el desarrollo de la aplicación.</p>
        </div>
        <button onClick={() => window.open(DONATE_URL, '_blank')} className="about-support-action">
          <Heart className="h-3.5 w-3.5" strokeWidth={1.8} /> Donar aquí{' '}
          <ExternalLink className="h-3 w-3 opacity-50" />
        </button>
      </div>
    </div>
  )
}
