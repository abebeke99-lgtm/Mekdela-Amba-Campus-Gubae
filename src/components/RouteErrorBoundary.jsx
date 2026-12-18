import { Component } from 'react';
import { translateText } from '../i18n/TranslationProvider.jsx';

export default class RouteErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('A route failed to render.', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="loading-screen" role="alert">
        <h1>{translateText('Something went wrong.')}</h1>
        <p>{translateText('Please reload the page to try again.')}</p>
        <button className="secondary-button" type="button" onClick={() => window.location.reload()}>
          {translateText('Reload')}
        </button>
      </main>
    );
  }
}
