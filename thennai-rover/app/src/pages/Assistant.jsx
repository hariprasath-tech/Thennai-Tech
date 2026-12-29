import { useEffect, useState } from 'react';
import AppHeader from '../components/AppHeader.jsx';
import Button from '../components/Button.jsx';
import Input from '../components/Input.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import { getAssistantNotes, saveAssistantNote } from '../services/database.js';
import '../styles/connectivity.css';

export default function Assistant() {
  const { isOnlineMode, enqueueSync } = useConnectivity();
  const [question, setQuestion] = useState('');
  const [notes, setNotes] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    void getAssistantNotes().then(setNotes);
  }, []);

  const handleAsk = async (event) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;

    if (!isOnlineMode) {
      setStatusMessage('Good internet needed for this step');
      return;
    }

    const saved = await saveAssistantNote({
      question: trimmed,
      answer:
        'Cloud request ready. Connect your AI assistant endpoint to fetch live coconut crop advice.',
    });
    await enqueueSync('assistant_query', { question: trimmed, localId: saved.id });
    setNotes((prev) => [saved, ...prev]);
    setQuestion('');
    setStatusMessage('Sent in Online mode and saved locally.');
  };

  return (
    <div className="app-shell">
      <AppHeader />

      <main className="app-main">
        <section className="field-card">
          <h1 className="field-card__title">Farm Assistant</h1>
          <p className="field-card__desc">
            Ask cloud AI questions about coconut care, pest alerts, and rover schedules.
          </p>

          {!isOnlineMode ? (
            <div className="field-notice" role="status">
              Weak or no internet. Working offline. Good internet needed for this step.
            </div>
          ) : null}

          <form onSubmit={handleAsk} className="log-list">
            <Input
              label="Ask a farming question"
              placeholder="e.g. Best mowing schedule after rain?"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (statusMessage) setStatusMessage('');
              }}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={!isOnlineMode || !question.trim()}
            >
              Ask Assistant (Cloud)
            </Button>
          </form>

          {statusMessage ? (
            <p className="field-card__desc" role="status">
              {statusMessage}
            </p>
          ) : null}
        </section>

        <section className="field-card">
          <h2 className="field-card__title">Saved Notes (Available Offline)</h2>
          {notes.length === 0 ? (
            <p className="field-card__desc">No saved assistant notes yet.</p>
          ) : (
            <div className="log-list">
              {notes.map((item) => (
                <div key={item.id} className="log-row">
                  <div>
                    <p className="log-row__title">{item.question}</p>
                    <p className="log-row__meta">{item.answer}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
