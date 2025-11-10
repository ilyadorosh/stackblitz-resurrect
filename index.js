require('dotenv').config()
var express = require('express');
var app = express();
var server = require('http').createServer(app);
var io = require('socket.io')(server);

const Groq = require('groq-sdk');

const groq = new Groq();

async function talk_Grok(topic) {
  const chatCompletion = await groq.chat.completions.create({
    "messages": [
      {
        "role": "system",
        "content": "respond with a valid html code only! No explanations about what the code does, just a background color that isn't white, when the color density is too high (ie dark) then the black font becomes unreadable. You might want the text to be in the complementary color.and some important facts and tips! It has to include 5 links with emoji to next related to the page topic and href of just a single descriptive of the topic word compounded using dash, but one slash. Then the next line contains 3 links to the topics completely unrelated but important."
      },
      {
        "role": "user",
        "content": "Example: This is about the sea. Complete: <html><body style='background-color:"
      },
      {
        "role": "assistant",
        "content": "blue'>Welcome to the page about sea. It's blue.<p> Next steps: <a href='/sport'>🚴🏼‍♀️</a> <a href='/travel'>🚢</a>"
      },
      {
        "role": "user",
        "content": "now an article about the topic: "+topic
      },
    ],
    //"model": "llama2-70b-4096",
    "model": "mixtral-8x7b-32768",
    "temperature": 0.5,
    "max_tokens": 2370,
    "top_p": 1,
    "stream": true,
    "stop": null
  });
   // console.log(chatCompletion.choices[0]?.message?.content || "");
  let ai_result="<html><body style='background-color:"
  for await (const chunk of chatCompletion) {
    process.stdout.write(chunk.choices[0]?.delta?.content || '');
    ai_result+= chunk.choices[0]?.delta?.content || ''
  }
  return ai_result;
};
  
  
app.get("/:id", (request, response)=>{
	console.log("hi heroine")
  talk_Grok(request.params.id).then(repl=> 
    response.send(repl)
  )
});

app.get("/animals/:id", (request, response)=>{
	console.log("hi heroine")
  talk_Grok(request.params.id).then(repl=> 
    response.send(repl)
  )
});

var port = process.env.PORT || 3000;
app.listen(port, function () {
	console.log('Server listening at port %d', port);
});

console.log("ho")