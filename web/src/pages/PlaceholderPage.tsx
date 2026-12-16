export default function PlaceholderPage({ title, body }: { title: string; body: string }) {
  return (
    <>
      <h2>{title}</h2>
      <div className="card">
        <p>{body}</p>
      </div>
    </>
  );
}
