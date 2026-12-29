// =============================================================================
// explain-training.js — Coach explanations for training mode (training.js) and
// the AI features (ai.js).
// =============================================================================
(function () {
  const sh = Sim.addX('Simulator'), tr = Sim.addX('Training'), ai = Sim.addX('AI coach');

  sh('rail.training', 'Training',
    '<p>Training mode turns the day\'s tickets into a <b>shift</b>: a list of tickets, each broken down into tasks that the simulator ticks off by itself as you do them.</p><p>Use it when you want to be told what to do next and be marked on how you did it. Use the Service Desk on its own when you want to work without the checklist.</p>',
    { real: 'New starters on a real service desk spend their first weeks "shadowing": working real tickets while a senior colleague watches and gives feedback. A training shift is the same idea.' });

  tr('trn.start', 'Start training',
    '<p>Opens the Training window. While a shift is running this button shows how many of its tickets you have resolved.</p><p>When a shift ends it changes to <b>Shift report</b> until you have looked at your marks.</p>');
  tr('trn.window', 'Training shift',
    '<p>A shift is made of the tickets <b>received for the day</b>: the open ones in your Service Desk queue, topped up with freshly generated practice cases so that there is always something new.</p><p>Nothing here is a separate exercise: every ticket is a normal ticket in the queue, and every task is checked against the real state of the simulated company.</p>',
    { real: 'A first-line technician typically closes 15 to 25 tickets a day. Speed comes from recognising the pattern quickly, which only comes from having seen it before.' });
  tr('trn.size', 'Length of the shift',
    '<p>How many tickets go on your list. About a third of them are new practice cases; the rest come from your queue, oldest first.</p><p>You can stop early with <b>End shift now</b>. Tickets you have not resolved score nothing but stay in the queue.</p>');
  tr('trn.topic', 'Practise one topic',
    '<p>Creates <b>one</b> practice case of this kind: the simulator really breaks something in the company (locks an account, stops a service, removes a licence) and a matching ticket arrives in the Service Desk.</p><p>A topic is greyed out when nobody is free for it, for example because everyone it could happen to already has an open ticket.</p>',
    { real: 'Repetition with small differences is how the routine jobs become automatic. A different person, PC and wording each time stops you memorising clicks instead of understanding.' });
  tr('trn.card', 'A ticket and its tasks',
    '<p>The ticket, and under it everything that has to be true before it is properly done. You do the work in the real tools; the list updates by itself after every change you make.</p><p>The first task is always triage (set the priority and take the ticket) and the last is writing it up and resolving it.</p>');
  tr('trn.step.need', 'Task that must be done',
    '<p>The ticket cannot be resolved until every one of these is true in the simulated company. The simulator checks the real state, so it does not matter which tool or command you used to get there.</p>',
    { warn: 'A task can become un-ticked. If you undo a fix (lock the account again, stop the service again) the tick goes away.' });
  tr('trn.step.look', 'Investigation task',
    '<p>Optional, but it earns marks. These are the checks a good technician makes <b>before</b> changing anything: looking at the service before restarting it, comparing <code>ping</code> with <code>nslookup</code>, opening the account before resetting it.</p><p>The simulator notices which commands you ran and which programs you opened, and on which PC.</p>',
    { real: 'Fixing without looking works until the day the obvious fix is the wrong one. The habit of confirming the cause first is what separates second-line from first-line.' });
  tr('trn.step.good', 'Good practice',
    '<p>Something that must <b>still be true</b> when you resolve the ticket: "password left alone", "read-only, not read and write", "account not deleted".</p><p>These are the mistakes that fix the ticket and cause a worse problem. They start ticked; you lose the marks by doing the thing you should not.</p>',
    { real: 'Typical example: a locked-out user is given a password reset "to be safe". Now their phone, which still has the old password, locks them out again within minutes.' });
  tr('trn.score', 'How a ticket is marked',
    '<p>Each resolved ticket is marked out of 100:</p><ul><li><b>20</b> for choosing the right priority at triage</li><li><b>45</b> for a real fix, written up and resolved</li><li><b>20</b> for investigation and good practice (in proportion to how many you got)</li><li><b>15</b> for working without help: minus 5 for each built-in hint, minus 3 for each AI coach answer</li></ul>',
    { real: 'Service desks measure much the same things: correct prioritisation, first-time fix rate, and how often a ticket had to be escalated.' });
  tr('trn.open', 'Open the ticket',
    '<p>Opens this ticket in the Service Desk. Read the request and the "Think first" questions, then triage it and start work.</p>');
  tr('trn.end', 'End shift now',
    '<p>Stops the shift and produces the report with what you have done so far. Unresolved tickets score nothing and stay in the Service Desk queue.</p>');
  tr('trn.report', 'Shift report',
    '<p>Where the marks went, ticket by ticket, with the time each one took from triage to resolution, and what to work on next.</p><p>The report stays here until you start another shift, and a summary is kept under Earlier shifts.</p>');
  tr('trn.grade', 'Grade',
    '<p>The average of all tickets in the shift, including unresolved ones at zero: <b>A</b> from 85, <b>B</b> from 70, <b>C</b> from 55, otherwise <b>D</b>.</p><p>A finished shift also pays an XP bonus on top of the XP of each ticket.</p>');
  tr('trn.history', 'Earlier shifts',
    '<p>Your last twelve shifts. Watch the average rather than the grade: it shows whether you are needing fewer hints and checking more before you change things.</p>');
  tr('trn.cases', 'Practice cases in your queue',
    '<p>Generated cases that are still open. Each one is a real fault in the simulated company until you fix it, and appears in the Service Desk like any other ticket.</p>');
  tr('trn.withdraw', 'Withdraw a practice case',
    '<p>Removes the case from the queue <b>and</b> undoes what it broke, so that no hidden fault is left behind in the company.</p>');

  ai('ai.button', 'AI coach',
    '<p>Optional. With your own <b>OpenRouter</b> API key the simulator can use an AI model for two things:</p><ul><li><b>writing new cases</b>: fresh wording, people and red herrings around the faults the simulator knows how to check</li><li><b>coaching</b>: an "Ask the AI coach" button in every ticket that gives a nudge based on what you have done so far</li></ul><p>Everything else in the simulator works without it.</p>',
    { warn: 'AI answers cost money on your OpenRouter account (usually a fraction of a penny each) and can be wrong. The task list, which checks the real state of the company, is always the judge.' });
  ai('ai.panel', 'AI in training mode',
    '<p>Shows whether the AI features are switched on and which model is used.</p><p><b>New AI-written case</b> asks the model to choose one of the simulator\'s faults and a person or PC that is free, and to write the ticket in a realistic voice. The fault itself is still injected and checked by the simulator, so an AI-written case is marked exactly like any other.</p>');
  ai('ai.key', 'OpenRouter API key',
    '<p>OpenRouter is a service that gives access to many AI models through one account. You create a key on its website and paste it here.</p><p>The key is handed straight to the desktop program, which stores it <b>encrypted with your Windows account</b> on this PC. The simulator page cannot read it back, it is never shown again, and it is sent only to <code>openrouter.ai</code> with each request.</p>',
    { warn: 'Treat an API key like a password: anyone who has it can spend your credit. Set a spending limit on the key at OpenRouter, and remove the key here if you pass this PC on.' });
  ai('ai.model', 'Model',
    '<p>Which AI model answers. Larger models write better cases and give more careful hints but cost more per answer; the prices shown are OpenRouter\'s, per million tokens (roughly 750,000 words).</p><p>A hint is a few hundred tokens in and out. A new case is about two thousand.</p>');
  ai('ai.test', 'Test the connection',
    '<p>Sends one very short question to the chosen model to prove that the key works, the model exists and your account has credit.</p>');
  ai('ai.remove', 'Remove the key',
    '<p>Deletes the saved key from this PC and switches the AI features off. Nothing else is affected.</p>');
  ai('ai.privacy', 'What is sent',
    '<p>For a hint: the text of the fictional ticket, its task list, the titles of your recent actions in the simulator, the commands you ran, and your question. For a new case: the list of faults and the fictional staff and PCs that are free.</p><p>Nothing from your real computer is sent: no files, no account names, no system information. Do not type real passwords or personal details into the chat.</p>');
  ai('ai.case', 'New AI-written case',
    '<p>Asks the model for one new ticket. It arrives in the Service Desk a few seconds later, marked "AI-written case".</p><p>If the answer cannot be used (a fault that does not exist, a person who is not free) nothing is created and you are told why.</p>');
  ai('ai.hint', 'Ask the AI coach',
    '<p>Opens a short conversation about <b>this</b> ticket. The coach knows the ticket, which tasks are done, and what you did last, and is told to guide you one step at a time rather than hand over the answer.</p><p>In a training shift each answer costs 3 of the 15 "without help" marks.</p>',
    { real: 'Asking a colleague is normal and expected. The skill is asking a good question: say what you have checked and what you saw, not just "it does not work".' });
  ai('ai.chat', 'Conversation with the AI coach',
    '<p>Type a question, or use one of the ready-made ones. The conversation is kept only while the simulator is open.</p>',
    { warn: 'The coach can only see the simulator. It may still suggest a tool or command that does not exist here; if it does, say so and it will correct itself.' });
})();
