import { supabase } from "./supabaseClient";

export async function signInOperator(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signOutOperator() {
  await supabase.auth.signOut();
}

// Clients viewing a project get an anonymous session (see data.js
// getSiteByAccessCode); that must never count as the operator being signed in.
function operatorOnly(session) {
  return session && !session.user?.is_anonymous ? session : null;
}

export async function getOperatorSession() {
  const { data } = await supabase.auth.getSession();
  return operatorOnly(data.session);
}

export function onOperatorAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(operatorOnly(session)));
  return () => data.subscription.unsubscribe();
}
