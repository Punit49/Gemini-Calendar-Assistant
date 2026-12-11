// Load environment variables from .env file
import { configDotenv } from "dotenv";
configDotenv();

// Gemini AI SDK for LLM-powered event handling
import { GoogleGenAI, FunctionCallingConfigMode, Type, FunctionResponse } from "@google/genai";

// Google APIs client for Calendar and OAuth
import { google, oauth2_v2 } from "googleapis";

// Readline for interactive CLI input
import * as readline from "readline";

// Destructure required credentials from environment variables
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GEMINI_API_KEY, REDIRECT_URI } =
  process.env;

// Setup readline interface for user prompts in terminal
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

// Initialize Gemini AI client
const genAI = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
});

// Reference to Gemini models for generating responses
const geminiModel = genAI.models;

// Create OAuth2 client for Google API authentication
const oAuth2Client = new google.auth.OAuth2(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  REDIRECT_URI,
);

// Will hold the Google Calendar API instance after authentication
let calendar;

// Authenticates the user via OAuth2 and sets credentials
async function authenticate() {

  // Generate the Google OAuth consent URL with calendar scope
  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: "offline",
    scope: ["https://www.googleapis.com/auth/calendar.events"],
  });

  console.log("Authorize this app by visiting this URL: ", authUrl);

  // Prompt user to paste the authorization code from the browser
  rl.question("Enter the code from that page here: ", async (code) => {
    try {
      // Exchange authorization code for access and refresh tokens
      const tokenResponse = await oAuth2Client.getToken(code);

      console.log("Token response -> ", tokenResponse);

      // Store tokens in the OAuth2 client for subsequent API calls
      oAuth2Client.setCredentials(tokenResponse.tokens);

      // This creates a Google Calendar API client that's ready to make authenticated requests.
      calendar = google.calendar({
        version: "v3",
        auth: oAuth2Client
      });

      console.log('Authentication successful!');

      // Start the interactive chat loop after successful auth
      queryGemini();

    } catch (error) {
      console.error("Error retrieving access token:", error);
      rl.close();
    }
  });
}

// Define function declarations for Gemini's function calling feature
const tools = [{
    functionDeclarations: [
        {
            name: "create_calendar_event",
            description: "create a calendar event for user based on user input.",
            parameters: {
                type: Type.OBJECT, // Type is an enum exported by the @google/genai SDK, and Type.OBJECT is just a constant that holds the string 'OBJECT'.
                properties: {
                    title: {
                        type: Type.STRING,
                        description: "The title of the event"
                    }, 
                    email: {
                        type: Type.STRING,
                        description: "User's email for the event"
                    }, 
                    date: {
                        type: Type.STRING,
                        description: "The date of the event in YYYY-MM-DD format (e.g., 2025-05-10)"
                    }, 
                    time: {
                        type: Type.STRING, 
                        description: "The time of the event (e.g., 3:00 PM or 15:00)"
                    }, 
                    timezone: {
                        type: Type.STRING,
                        description: "The timezone of the event (e.g., Asia/Kolkata, America/New_York)"
                    }
                }, 
                required: ["title", "email", "date", "time", "timezone"]
            }
        }
    ]
}];

// Stores conversation messages for multi-turn chat context
const chatHistory = [];

// Sends chat history to Gemini and returns the model's response
async function generate(){

    // Get today's date to inject into the system prompt
    const today = new Date().toISOString().slice(0, 10);

    // Call Gemini with chat history, system instructions, and tool config
    return geminiModel.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: chatHistory,
        config: {
            systemInstruction: `
                Today's date is ${today}.

                You are a smart assistant that helps users with any kind of query.

                If the user explicitly says they want to book a calendar,
                schedule a meeting, or talk to an agent, interpret it as
                a request to create a calendar event and use the
                create_calendar_event function if enough information is available.

                Ask only the necessary missing details.

                Once the calendar event is successfully created,
                return to normal assistant behavior.

                Do not continue suggesting or prompting about calendar
                bookings unless the user explicitly brings it up again.

                And if user explicitly says to include a meeting then mark addMeet true and schedule a meeting also, but first ask the user after you got to know that they want to create an event.

                For all other types of queries, respond normally as a helpful assistant.
            `,
            toolConfig: {
                functionCallingConfig: {
                    mode: FunctionCallingConfigMode.AUTO
                }
            },

            tools: tools
        }
    })
}

// Main chat loop — prompts user, sends to Gemini, handles function calls
async function queryGemini(){

    rl.question("Ask Gemini (or say 'book calendar'): ", async (query) => {

        try {
            // Add user's message to chat history
            chatHistory.push({
                role: "user",
                parts: [{text: query}]
            });

            // Send conversation to Gemini and get response
            let response = await generate();

            // Append model's response to chat history
            chatHistory.push(response.candidates[0].content);

            let functionResult;

            // Check if Gemini wants to call a function
            if(response.functionCalls?.length > 0){

                const func = response.functionCalls[0];

                console.log("Function Call received: ");
                console.log("Function name - ", func.name);
                console.log("Function arguments: ", func.args);

                // Handle the calendar event creation function call
                if(func.name === "create_calendar_event"){

                    // Extract event details from Gemini's function arguments
                    const { title, email, date, time, timezone, addMeet } = func.args;

                    try {

                        // Create the calendar event and get the event link
                        const link = await bookAEvent(title, date, email, timezone, time, addMeet);

                        functionResult = { success: true, link };
                    } catch (error) {
                        functionResult = { success: false, error: error.message };
                    }
                } else {
                    functionResult = { success: false, error: "Unknown Function" };
                }

                // Send the function result back to Gemini for a natural language response
                chatHistory.push({
                    role: "user",
                    parts: [{
                        functionResponse: {
                            name: func.name,
                            response: functionResult
                        }
                    }]
                });

                // Re-generate so Gemini can summarize the function result to the user
                response = await generate();
            }

            // Display Gemini's text response and add it to chat history
            if(response.text){

                console.log("Gemini:", response.text);

                chatHistory.push({
                    role: "model",
                    parts: [{text: response.text}]
                });
            }

        } catch (error) {
            console.error("Error querying Gemini: ", error);
        }

        // Recursively call to keep the chat loop running
        queryGemini();
    });
}

// Converts 12-hour or 24-hour time string to { hours, minutes } in 24-hour format
const convertTo24Hours = (time) => {

    // Parse time string like "3:00 PM", "15:00", or "3 PM"
    const match = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);

    if(!match) throw new Error("Invalid time format. Use 3:00 PM or 15:00 format.");

    let hours = Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    const period = match[3]?.toUpperCase();

    if(minutes > 59){
        throw new Error("Invalid time provided");
    }

    // Handle 12-hour format with AM/PM
    if(period){

        if(hours < 1 || hours > 12){
            throw new Error("Invalid time provided");
        }

        // Convert 12 to 0 for AM, then add 12 for PM
        hours = hours % 12;

        if(period === "PM"){
            hours += 12;
        }

    } else if(hours > 23){
        throw new Error("Invalid time provided");
    }

    return { hours, minutes };
}

// Creates a Google Calendar event and returns the event link
async function bookAEvent(title, date, email, timezone, time, addMeet = true){

    // Ensure the calendar client is authenticated before proceeding
    if(!calendar){
        throw new Error("Google calendar is not authenticated");
    }

    // Convert user-provided time to 24-hour format
    const { hours, minutes } = convertTo24Hours(time);

    // Build the start datetime string in ISO format
    const startDateTime = `${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;

    // Calculate end time as 1 hour after start
    let endHours = hours + 1;
    let endDateStr = date;

    if(endHours >= 24){
        endHours -= 24;
        const nextDay = new Date(`${date}T:00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        endDateStr = nextDay.toISOString().slice(0, 10);
    }

    const endDateTime = `${endDateStr}T${String(endHours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`

    // Build the event object for the Google Calendar API
    const event = {
        summary: title,

        start: {
            dateTime: startDateTime, timeZone: timezone
        },

        end: {
            dateTime: endDateTime,
            timeZone: timezone
        },

        attendees: [
            {email: email}
        ],

        // Conditionally attach a Google Meet conference link
        ...(addMeet && {conferenceData: {
            createRequest: {
                requestId: `meet - ${Date.now()}`,
                conferenceSolutionKey: {
                    type: "hangoutsMeet"
                }
            }
        }})
    }

    console.log('Event is:', event);

    // Insert the event into the user's primary calendar
    const calendarResponse = await calendar.events.insert({
        calendarId: 'primary',
        requestBody: event,
        conferenceDataVersion: 1
    });

    console.log("Calendar Event Created: ", calendarResponse.data.htmlLink);

    return calendarResponse.data.htmlLink;
}

// Kick off the OAuth flow to start the app
authenticate();

