import { Route, Routes } from "react-router-dom";

function Placeholder() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">CampusBite</h1>
      <p className="text-base">Phase 0 scaffold OK.</p>
      <p className="text-xs text-neutral-600">
        Concept prototype for the Swiggy Food for Thought challenge. Not
        affiliated with or endorsed by Swiggy.
      </p>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Placeholder />} />
    </Routes>
  );
}
