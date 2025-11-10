function getSelectedText() {
  if (window.getSelection) {
      return window.getSelection();
  }
  else if (document.selection) {
      return document.selection.createRange().text;
  }
  return '';
}

function save_text_extra(){
  let paragraph = getSelectedText()+"";//document.querySelector('#input').value
  console.log("inside the saving funciton", paragraph)
  socket.emit('save_text_extra', paragraph);
}