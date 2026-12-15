import Foundation
import Security
import PDFKit
let args = CommandLine.arguments
func output(_ data: Data){ FileHandle.standardOutput.write(data) }
if args[1] == "pdf" {
        guard let pdf=PDFDocument(url: URL(fileURLWithPath:args[2])), !pdf.isLocked else {exit(2)}
        output(try JSONEncoder().encode((0..<pdf.pageCount).map{pdf.page(at:$0)?.string ?? ""}))
} else {
    var q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"local.ai-form-assistant",kSecAttrAccount as String:args[2]]
    var status:OSStatus = 0
    switch args[1] {
    case "set":
        let value = [kSecValueData as String:FileHandle.standardInput.readDataToEndOfFile()]
        status=SecItemUpdate(q as CFDictionary,value as CFDictionary)
        if status == errSecItemNotFound { q.merge(value){_,new in new}; status=SecItemAdd(q as CFDictionary,nil) }
    case "delete": status=SecItemDelete(q as CFDictionary)
    case "get":
        q[kSecReturnData as String]=true
        var item:CFTypeRef?
        status=SecItemCopyMatching(q as CFDictionary,&item)
        if status == errSecSuccess {output(item as! Data)}
    default: exit(2)
    }
    if status != errSecSuccess && status != errSecItemNotFound {exit(1)}
}
