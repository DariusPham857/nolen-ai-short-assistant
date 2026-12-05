import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { GeistMono } from 'geist/font/mono';
import './globals.css';
import { WorkspaceLocaleProvider } from '../components/workstation/workspace-locale';
const sora = localFont({ src: './fonts/Sora.ttf', variable: '--font-display', display: 'swap', weight: '100 800' });
const inter = localFont({ src: './fonts/Inter.ttf', variable: '--font-body', display: 'swap', weight: '100 900' });
export const metadata:Metadata={title:'Nolen · Film production',description:'Local short-film production assistant'};
/** Restrained shell shared by create/read and unlock screens. */
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en" className={`${sora.variable} ${inter.variable} ${GeistMono.variable}`}><body><WorkspaceLocaleProvider><header data-app-header className="app-masthead"><span className="font-semibold tracking-tight">NOLEN<span className="brand-dot" aria-hidden="true">.</span> <span className="text-studio-400 font-normal">/ Film studio</span></span><span className="text-xs text-studio-400">Local workspace</span></header><main>{children}</main></WorkspaceLocaleProvider></body></html>;
}
